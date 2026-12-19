import { countText } from "./words"

self.onmessage = (event: MessageEvent<string>) => self.postMessage(countText(event.data))
