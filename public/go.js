// Keep the original direct links, lobby query parameters and browser history.
const dest=new URL('index.html',location.href);
dest.search=location.search;
dest.hash=document.body.dataset.page;
location.replace(dest);
