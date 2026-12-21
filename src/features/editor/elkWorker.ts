import Elk, { type ElkNode, type ElkLayoutArguments } from "elkjs/lib/elk-api.js"
import workerUrl from "elkjs/lib/elk-worker.min.js?url"

// Mermaid creates a new layout engine per diagram. Share one worker across renders.
let engine: InstanceType<typeof Elk> | undefined

export default class ElkWorker {
  layout(graph: ElkNode, options?: ElkLayoutArguments) {
    engine ??= new Elk({ workerUrl })
    // Mermaid attaches drawing callbacks to nodes. ELK only needs the JSON
    // graph, and postMessage cannot clone those functions.
    const data: ElkNode = JSON.parse(JSON.stringify(graph))
    return engine.layout(data, options)
  }
}
