import { CONTEXT_CHAR_LIMIT } from "./types"

export type Reference = { name:string; text:string }

export function excerpts(files:Reference[], limit = CONTEXT_CHAR_LIMIT) {
  let remaining = limit
  const result = files.map(file=>({...file}))
  const ordered = [...result].sort((a,b)=>a.text.length-b.text.length)
  ordered.forEach((file,i)=>{
    const size = Math.max(0,Math.floor(remaining/(ordered.length-i)))
    file.text = file.text.slice(0,size).replace(/[\ud800-\udbff]$/,"")
    remaining -= file.text.length
  })
  return result
}

export function referenceText(files:Reference[]) {
  return files.map(({name,text}) => "### " + name.replace(/[\r\n]/g," ") + "\n" + text).join("\n\n")
}
