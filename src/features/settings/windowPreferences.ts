import { availableMonitors, getCurrentWindow, PhysicalPosition, PhysicalSize } from "@tauri-apps/api/window"
import { listen } from "@tauri-apps/api/event"
import { useGeneral } from "./general"
import { useWorkspace } from "../workspace/store"
import { stepFontSize } from "./appearance"
import { setFontSize } from "./prefs"

const key = "vialo.bounds.v1"
export function watchPreferences(quit:()=>void) {
  const cleanup: (()=>void)[]=[]
  let disposed=false, timer=0
  const motion = () => document.documentElement.classList.toggle("reduce-motion",useGeneral.getState().reduceMotion)
  motion()
  const wheel=(event:WheelEvent)=>{
    if (!(event.target instanceof Element) || event.defaultPrevented || !event.deltaY || event.altKey || event.shiftKey) return
    const pane=event.target.closest<HTMLElement>(".editor-host .cm-scroller")
    if (!pane || event.target.closest("dialog,.cm-tooltip,.vp-table-wrap,select,input")) return
    const options=useGeneral.getState()
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      if (options.wheelZoom) void setFontSize(stepFontSize(useWorkspace.getState().fontSize,event.deltaY<0?1:-1))
    } else if (options.speed!==100 && Math.abs(event.deltaX)<Math.abs(event.deltaY)) {
      event.preventDefault()
      const unit=event.deltaMode===1?24:event.deltaMode===2?pane.clientHeight:1
      pane.scrollTop += event.deltaY*unit*options.speed/100
    }
  }
  window.addEventListener("wheel",wheel,{passive:false})
  cleanup.push(()=>window.removeEventListener("wheel",wheel))
  let remember=()=>{}
  cleanup.push(useGeneral.subscribe((next,prev)=>{
    motion()
    if (next.windowBounds!==prev.windowBounds) {
      if (next.windowBounds) remember()
      else localStorage.removeItem(key)
    }
  }))
  if ("__TAURI_INTERNALS__" in window && /Win/.test(navigator.platform)) {
    const win=getCurrentWindow()
    const track=(task:Promise<()=>void>)=>void task.then(fn=>{if(disposed)fn();else cleanup.push(fn)}).catch(()=>{})
    track(listen("vialo-tray-quit",quit))
    const capture=async()=>{
      if (!useGeneral.getState().windowBounds || await win.isMinimized() || await win.isFullscreen()) return
      const [pos,size,max]=await Promise.all([win.outerPosition(),win.innerSize(),win.isMaximized()])
      if (disposed || !useGeneral.getState().windowBounds) return
      const normal=max?JSON.parse(localStorage.getItem(key)||"{}"):{x:pos.x,y:pos.y,width:size.width,height:size.height}
      localStorage.setItem(key,JSON.stringify({...normal,max}))
    }
    remember=()=>{
      clearTimeout(timer)
      if (useGeneral.getState().windowBounds) timer=window.setTimeout(()=>void capture().catch(()=>{}),250)
    }
    async function restore(){
      if (!useGeneral.getState().windowBounds) return
      const {x,y,width,height,max}=JSON.parse(localStorage.getItem(key)||"{}")
      if ([x,y,width,height].every(Number.isFinite) && width>0 && height>0) {
        const screen=(await availableMonitors()).find(m=>x>=m.position.x-16 && y>=m.position.y-16 &&
          x+120<m.position.x+m.size.width && y+60<m.position.y+m.size.height)
        if (screen && !disposed) {
          await win.setSize(new PhysicalSize(Math.min(width,screen.size.width),Math.min(height,screen.size.height)))
          await win.setPosition(new PhysicalPosition(x,y))
        }
      }
      if (max && !disposed) await win.maximize()
    }
    void restore().catch(()=>{}).then(()=>{
      if (disposed) return
      track(win.onMoved(remember))
      track(win.onResized(remember))
    })
  }
  return ()=>{disposed=true;clearTimeout(timer);cleanup.forEach(fn=>fn())}
}
