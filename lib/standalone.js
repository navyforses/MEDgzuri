// Run behind a TLS reverse proxy. The host timer runs in a separate process.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const routes = require('../vercel.json').rewrites
const staticDir = path.resolve(__dirname, '../public-site')
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript',
    '.json':'application/json', '.svg':'image/svg+xml'}
const endpoints = new Map(routes.filter(r=>r.source.startsWith('/api/'))
    .map(r=>[r.source,r.destination.split('?')[0]]))
const pages = new Map(routes.filter(r=>r.destination.endsWith('.html')).map(r=>[r.source,r.destination]))
pages.set('/','/index.html')

async function body(req) {
    const chunks=[]
    let size=0
    for await(const chunk of req) {
        size+=chunk.length
        if(size>256*1024) throw new RangeError()
        chunks.push(chunk)
    }
    const raw=Buffer.concat(chunks).toString('utf8')
    if(!raw) return {}
    if(req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))
        return Object.fromEntries(new URLSearchParams(raw))
    return JSON.parse(raw)
}

function createServer(){
    // Load only generated client assets, never serve the source tree.
    const assets=new Map()
    for(const name of fs.readdirSync(staticDir)){
        const mime=types[path.extname(name)]
        if(mime)assets.set('/'+name,{mime,data:fs.readFileSync(path.join(staticDir,name))})
    }
    return http.createServer(async(req,res)=>{
        res.status=code=>{res.statusCode=code;return res}
        res.json=value=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value))}
        res.send=value=>res.end(value)
        res.setHeader('X-Content-Type-Options','nosniff')
        res.setHeader('Referrer-Policy','no-referrer')
        res.setHeader('Cache-Control','private, no-store')
        try {
            const url=new URL(req.url,'http://localhost')
            const route=url.pathname
            if(route==='/health')return res.json({ok:true})
            if(route==='/grantkit'||route.startsWith('/grantkit/')){
                res.writeHead(302,{Location:'/?kind=fund'})
                return res.end()
            }
            if(endpoints.has(route)){
                // Only trust the single address overwritten by the loopback proxy.
                const ip=req.headers['x-real-ip']
                req.headers['x-forwarded-for']=process.env.MG_LOCAL_PROXY==='true'&&require('node:net').isIP(ip)
                    ?ip:req.socket.remoteAddress
                req.headers['x-real-ip']=req.headers['x-forwarded-for']
                req.query=Object.fromEntries(url.searchParams)
                delete req.query.mg
                if(req.method==='POST'){
                    if(req.headers['content-type']?.startsWith('multipart/'))return res.status(415).end()
                    try{req.body=await body(req)}
                    catch(e){return res.status(e instanceof RangeError?413:400).end()}
                }
                if(route==='/api/catalog'){
                    // No public cron route on a standalone host, even if a stale secret remains.
                    if(req.method==='GET')delete req.headers.authorization
                    return await require('./catalog-api')(req,res)
                }
                return await require('..'+endpoints.get(route))(req,res)
            }
            if(!['GET','HEAD'].includes(req.method))return res.status(405).end()
            const asset=assets.get(pages.get(route)||route)
            if(!asset)return res.status(404).end()
            res.setHeader('Content-Type',asset.mime+'; charset=utf-8')
            res.end(req.method==='HEAD'?undefined:asset.data)
        }catch{
            if(!res.headersSent)res.statusCode=500
            res.end()
        }
    })
}
if(require.main===module)createServer().listen(Number(process.env.PORT||3000),'127.0.0.1')
module.exports={createServer}
