import {getPlatformProxy} from 'wrangler'
import http from 'node:http'
import fs from 'node:fs'
fs.mkdirSync('.wrangler',{recursive:true})
const configPath='.wrangler/panel-preview.jsonc'
fs.writeFileSync(configPath,JSON.stringify({name:'medgzuri-preview-local',compatibility_date:'2026-01-15',workers_dev:false,preview_urls:false,services:[{binding:'WEB',service:'medgzuri-staging',remote:true}]}))
const proxy=await getPlatformProxy({configPath,persist:false,remoteBindings:true,envFiles:[]})
const host='127.0.0.1:39150',origin='http://'+host, target=origin
const server=http.createServer(async(req,res)=>{
    try{
        if(req.headers.host!==host||!/^\/[a-zA-Z0-9._/-]*(\?[^#]*)?$/.test(req.url)||req.url.startsWith('//')||
            !['GET','POST'].includes(req.method)||req.method==='POST'&&req.headers.origin!==origin) {
            res.writeHead(403);return res.end()
        }
        let body,headers={}
        if(req.method==='POST'){
            let chunks=[],size=0
            for await(const part of req){size+=part.length;if(size>65536)throw Error();chunks.push(part)}
            body=Buffer.concat(chunks)
            headers={'content-type':req.headers['content-type'],origin:target,'content-length':String(body.length)}
            if(req.headers.authorization)headers.authorization=req.headers.authorization
        }
        const response=await proxy.env.WEB.fetch(target+req.url,{method:req.method,headers,body,redirect:'manual'})
        res.setHeader('content-type',response.headers.get('content-type')||'text/plain')
        res.setHeader('cache-control','no-store')
        res.setHeader('x-frame-options','DENY')
        res.setHeader('referrer-policy','no-referrer')
        res.setHeader('content-security-policy',"default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';frame-ancestors 'none';base-uri 'none';form-action 'self'")
        const location=response.headers.get('location')
        if(location?.startsWith(target+'/'))res.setHeader('location',location.slice(target.length))
        res.writeHead(response.status);res.end(Buffer.from(await response.arrayBuffer()))
    }catch{res.writeHead(502);res.end()}
})
server.listen(39150,'127.0.0.1',()=>console.log(origin+'/login'))
setTimeout(()=>server.close(async()=>{await proxy.dispose();process.exit()}),75*60*1000).unref()
