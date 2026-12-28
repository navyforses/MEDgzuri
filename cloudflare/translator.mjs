import {WorkerEntrypoint} from 'cloudflare:workers'
import {translate} from './translate.mjs'
export class Georgian extends WorkerEntrypoint{
    async draft(text){return translate(this.env.AI,text)}
}
export default {}
