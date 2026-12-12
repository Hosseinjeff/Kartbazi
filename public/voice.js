// In-table voice chat — WebRTC mesh (peer-to-peer) between the players
// at one table. Signalling travels over the game's own WebSocket
// (server message { type: 'voice', to, payload }); there is no media
// server in this milestone. Audio is Opus (the WebRTC default), in-table
// only, push-to-talk, never recorded and never stored.
//
// TRANSPORT SEAM — the interface below is the swap point for the
// deployment-time SFU (self-hosted LiveKit):
//   enable() / disable()            — mic on / off
//   setTalking(on)                  — push-to-talk (hold to speak)
//   setSelfMuted(muted)             — mute my own mic
//   setPeerMuted(peerId, muted)     — mute one player's audio for me
//   connectTo(peerId, sendSignal)   — start a call to a peer
//   handleSignal(from, kind, data, sendSignal) — answer/ICE from a peer
//   removePeer(peerId)              — peer left the table
//   onSpeaking(peerId, speaking)    — callback for the speaking indicator
//   onPeerState(peerId, state)      — callback: 'calling' | 'connected' | 'closed'
// A LiveKit transport must implement the same methods and speak the same
// { type: 'voice' } messages; the table UI and the server relay do not
// change. The mesh works for 2-4 players; beyond that an SFU is needed.

// ICE servers: empty by default — on one network (localhost / LAN) the
// peers connect with host candidates only. At deployment, the table page
// fetches GET /api/config and passes the team's OWN coturn list here
// (TURN over TLS on port 443 — the only TURN flavour that survives
// restricted networks in Iran; see DEPLOY.md). Do NOT depend on Google's
// public STUN in production. No TURN credentials are ever hardcoded here.
export const ICE_SERVERS = [];

// DEPLOY-TIME TRANSPORT — LiveKit (SFU) plugs in here, not in the table:
// the VoiceChat methods below are the transport seam (see the header
// comment). A LiveKit transport implements the same methods and speaks
// the same { type: 'voice' } signalling; the table UI, the server relay
// and the room code do not change. The mesh stays for 2-4 players and
// for local play; the SFU takes over when LIVEKIT_URL is set on the
// server (GET /api/config returns livekitUrl — null until then).
// LiveKit server itself runs as a separate Docker container on the
// deploy host (see DEPLOY.md §4); no LiveKit code or key lives in the
// browser bundle.

// Speaking detection: RMS audio level above this, sustained ~150 ms.
const SPEAK_LEVEL = 0.02;
const SPEAK_CHECK_MS = 120;

export class VoiceChat {
  constructor({ onSpeaking = () => {}, onPeerState = () => {}, iceServers = null } = {}) {
    this.onSpeaking = onSpeaking;
    this.onPeerState = onPeerState;
    // ICE servers for this table: from GET /api/config when deployed,
    // the default (empty = host candidates only) when local. Stored per
    // instance so two tables on one page never share a stale list.
    this.iceServers = Array.isArray(iceServers) ? iceServers : ICE_SERVERS;
    this.localStream = null; // MediaStream from getUserMedia
    this.localAnalyser = null;
    this.localLevel = 0;
    this.enabled = false; // mic acquired
    this.talking = false; // push-to-talk held
    this.selfMuted = false;
    this.peers = new Map(); // peerId -> { pc, audioEl, analyser, level, speaking, pendingCandidates }
    this.audioContext = null;
    this._speakTimer = null;
  }

  get active() {
    return this.enabled;
  }

  get micLive() {
    return this.enabled && this.talking && !this.selfMuted;
  }

  // Ask for the microphone. Called only when the player presses the
  // voice button — never on page load. Returns true on success.
  async enable() {
    if (this.enabled) return true;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return false;
    }
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch {
      return false;
    }
    // The mic starts OFF: push-to-talk only, so nobody broadcasts
    // background noise by accident.
    for (const track of this.localStream.getAudioTracks()) track.enabled = false;
    try {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
      this.localAnalyser = this._attachMeter(this.localStream);
    } catch {
      this.localAnalyser = null; // level meter is best-effort
    }
    this.enabled = true;
    this._startLevelLoop();
    return true;
  }

  disable() {
    this.enabled = false;
    this.talking = false;
    if (this._speakTimer) {
      clearInterval(this._speakTimer);
      this._speakTimer = null;
    }
    for (const peerId of [...this.peers.keys()]) this.removePeer(peerId);
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) track.stop();
      this.localStream = null;
    }
    this.localAnalyser = null;
    this.audioContext?.close().catch(() => {});
    this.audioContext = null;
    this.onSpeaking('me', false);
  }

  // Push-to-talk: hold to speak. The mic track is enabled only while
  // held AND not self-muted.
  setTalking(on) {
    this.talking = Boolean(on);
    this._applyMic();
  }

  setSelfMuted(muted) {
    this.selfMuted = Boolean(muted);
    this._applyMic();
  }

  setPeerMuted(peerId, muted) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    peer.muted = Boolean(muted);
    if (peer.audioEl) peer.audioEl.muted = peer.muted;
  }

  _applyMic() {
    if (!this.localStream) return;
    const live = this.talking && !this.selfMuted;
    for (const track of this.localStream.getAudioTracks()) track.enabled = live;
  }

  // -- mesh transport ---------------------------------------------------------
  _peer(peerId) {
    let peer = this.peers.get(peerId);
    if (peer) return peer;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    peer = { pc, audioEl: null, analyser: null, muted: false, speaking: false, pendingCandidates: [] };
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) pc.addTrack(track, this.localStream);
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate && this._sendSignal) {
        this._sendSignal(peerId, 'candidate', ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate);
      }
    };
    pc.ontrack = (ev) => {
      const stream = ev.streams[0];
      if (!stream) return;
      const audioEl = peer.audioEl || document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.srcObject = stream;
      audioEl.muted = peer.muted;
      if (!peer.audioEl) document.body.appendChild(audioEl);
      peer.audioEl = audioEl;
      try {
        peer.analyser?.source.disconnect();
        peer.analyser = this._attachMeter(stream);
      } catch {
        peer.analyser = null;
      }
      this.onPeerState(peerId, 'connected');
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.onPeerState(peerId, 'closed');
      }
    };
    this.peers.set(peerId, peer);
    return peer;
  }

  // Start a call to a peer. sendSignal(to, kind, data) sends one
  // signalling message through the game server. Stored for ICE.
  async connectTo(peerId, sendSignal) {
    if (!this.enabled) return false;
    this._sendSignal = sendSignal;
    const peer = this._peer(peerId);
    this.onPeerState(peerId, 'calling');
    try {
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      sendSignal(peerId, 'offer', { type: offer.type, sdp: offer.sdp });
      return true;
    } catch {
      return false;
    }
  }

  // One signalling message from a peer (relayed by the game server).
  async handleSignal(fromPeerId, kind, data, sendSignal) {
    if (!this.enabled) return false;
    this._sendSignal = sendSignal;
    const peer = this._peer(fromPeerId);
    try {
      if (kind === 'offer') {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(data));
        for (const c of peer.pendingCandidates.splice(0)) {
          await peer.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        sendSignal(fromPeerId, 'answer', { type: answer.type, sdp: answer.sdp });
      } else if (kind === 'answer') {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(data));
        for (const c of peer.pendingCandidates.splice(0)) {
          await peer.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
      } else if (kind === 'candidate') {
        if (!data) return true;
        if (peer.pc.remoteDescription) {
          await peer.pc.addIceCandidate(new RTCIceCandidate(data)).catch(() => {});
        } else {
          if (peer.pendingCandidates.length < 64) peer.pendingCandidates.push(data);
        }
      } else {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  removePeer(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    try {
      peer.pc.close();
    } catch {
      // ignore
    }
    if (peer.audioEl) peer.audioEl.remove();
    peer.analyser?.source.disconnect();
    if (peer.speaking) {
      peer.speaking = false;
      this.onSpeaking(peerId, false);
    }
  }

  // -- speaking indicator -------------------------------------------------------
  _attachMeter(stream) {
    if (!this.audioContext) return null;
    const source = this.audioContext.createMediaStreamSource(stream);
    const analyser = this.audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    return { source, analyser, data: new Uint8Array(analyser.fftSize) };
  }

  _levelOf(meter) {
    if (!meter) return 0;
    const { analyser, data } = meter;
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / data.length);
  }

  _startLevelLoop() {
    if (this._speakTimer) return;
    this._speakTimer = setInterval(() => {
      if (!this.enabled) return;
      this.localLevel = this._levelOf(this.localAnalyser);
      // My own speaking ring (local peer id is 'me').
      const iAmSpeaking = this.micLive && this.localLevel > SPEAK_LEVEL;
      this.onSpeaking('me', iAmSpeaking);
      for (const [peerId, peer] of this.peers) {
        const level = this._levelOf(peer.analyser);
        const speaking = level > SPEAK_LEVEL;
        if (speaking !== peer.speaking) {
          peer.speaking = speaking;
          this.onSpeaking(peerId, speaking);
        }
      }
    }, SPEAK_CHECK_MS);
  }
}
