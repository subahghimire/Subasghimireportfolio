const ALLOWED = new Set(["ekantipur.com","www.ekantipur.com","onlinekhabar.com","www.onlinekhabar.com"]);
const decode = s => String(s||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)));
const strip = s => decode(s).replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
const tag = (xml,name) => {const m=xml.match(new RegExp("<"+name+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+name+">","i"));return m?decode(m[1].trim()):""};
function allowed(url){try{const u=new URL(url);return u.protocol==="https:"&&ALLOWED.has(u.hostname)}catch{return false}}
async function fetchText(url,timeout=9000){const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 (compatible; 24HourStudioNews/1.0)","Accept":"application/rss+xml,application/xml,text/html;q=0.9,*/*;q=0.8"},signal:AbortSignal.timeout(timeout),redirect:"follow"});if(!r.ok)throw new Error("News source returned "+r.status);return {text:await r.text(),url:r.url,contentType:r.headers.get("content-type")||""}}
export default async function handler(req,res){
 res.setHeader("Cache-Control","s-maxage=180, stale-while-revalidate=300");
 if(req.method!=="GET")return res.status(405).json({error:"GET only"});
 try{
  if(typeof req.query?.url==="string"){
   const target=req.query.url;if(!allowed(target))return res.status(400).json({error:"Unsupported publisher URL"});
   const page=await fetchText(target,10000);if(!allowed(page.url))return res.status(400).json({error:"Redirect outside supported publishers"});
   const html=page.text;
   const meta=(name)=>{const re=new RegExp('<meta[^>]+(?:property|name)=["\\']'+name+'["\\'][^>]+content=["\\']([^"\\']*)["\\'][^>]*>|<meta[^>]+content=["\\']([^"\\']*)["\\'][^>]+(?:property|name)=["\\']'+name+'["\\'][^>]*>','i');const m=html.match(re);return strip(m?.[1]||m?.[2]||"")};
   const title=meta("og:title")||strip(tag(html,"title"));
   const description=meta("og:description")||meta("description");
   const paras=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>strip(m[1])).filter(t=>t.length>45);
   const lead=paras.slice(0,3).join(" ").slice(0,520);
   return res.status(200).json({title,excerpt:(description||lead||"प्रकाशकले पढ्नका लागि मूल लेख उपलब्ध गराएको छ।").slice(0,650),url:page.url,source:new URL(page.url).hostname});
  }
  const q=typeof req.query?.q==="string"?req.query.q.trim().slice(0,180):"";
  const source=typeof req.query?.source==="string"?req.query.source:"all";
  if(!q)return res.status(400).json({error:"खोज्ने विषय लेख्नुहोस्।"});
  const domain=source==="ekantipur"?"site:ekantipur.com":source==="onlinekhabar"?"site:onlinekhabar.com":"(site:ekantipur.com OR site:onlinekhabar.com)";
  const feed="https://news.google.com/rss/search?q="+encodeURIComponent(q+" "+domain)+"&hl=ne&gl=NP&ceid=NP:ne";
  const {text:xml}=await fetchText(feed,10000);
  const items=[...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(m=>{
   const block=m[1],title=strip(tag(block,"title")),rawUrl=tag(block,"link"),date=strip(tag(block,"pubDate")),description=strip(tag(block,"description")),src=strip(tag(block,"source"));
   let url=rawUrl;try{const u=new URL(rawUrl);if(u.hostname==="news.google.com"){const m2=block.match(/<link[^>]*>(https?:[^<]+)<\/link>/i);if(m2)url=decode(m2[1])}}catch{}
   let host="";try{host=new URL(url).hostname.replace(/^www\./,"")}catch{}
   if(!title||!ALLOWED.has(host)&&!host.endsWith(".ekantipur.com")&&!host.endsWith(".onlinekhabar.com"))return null;
   return {title,url,date,source:host.includes("ekantipur")?"eKantipur":"Onlinekhabar",excerpt:description.slice(0,300)||src};
  }).filter(Boolean).slice(0,12);
  return res.status(200).json({query:q,items});
 }catch(error){console.error("News search error:",error);return res.status(502).json({error:"समाचार स्रोत अहिले उपलब्ध छैन। केहीबेरपछि फेरि प्रयास गर्नुहोस्।"})}
}