import {WorkerEntrypoint} from 'cloudflare:workers'
import daily from './daily.mjs'

// Accessible only from a private service binding. No HTTP handler.
export class SourceCheck extends WorkerEntrypoint {
    async check(){
        return daily.scheduled({},this.env)
    }
}
export default daily
