const files=require('./edge-files.json')
function get(name){
    if(!Object.hasOwn(files,name))throw Error('Missing asset')
    return files[name]
}
module.exports={
    accessSync:get,
    statSync:get,
    readFileSync(name){
        const {text}=get(name)
        if(text===undefined)throw Error('Metadata only')
        return text
    }
}
