/* 摘抄同步：供 find.html 使用 */
const G_TOKEN='yg_ghtoken', G_GID='yg_gistid';
function gReady(){ return !!(localStorage.getItem(G_TOKEN) && localStorage.getItem(G_GID)) }
async function gPush(){
  if(!gReady()) return false;
  try{
    const content=JSON.stringify(qLoad());
    const r=await fetch('https://api.github.com/gists/'+localStorage.getItem(G_GID),{
      method:'PATCH',
      headers:{'Authorization':'Bearer '+localStorage.getItem(G_TOKEN),'Content-Type':'application/json'},
      body:JSON.stringify({files:{'quotes.json':{content:content}}})
    });
    return r.ok;
  }catch(e){ return false }
}
