import { useEffect, useRef, useState } from "react";
import { apiClient } from "./client";
import {createImageLoader} from './image-loader.mjs';
const images=createImageLoader((path:string)=>apiClient.getBlob('/api/admin/content-studio'+path));
window.addEventListener('pagehide',()=>images.clear());
window.addEventListener('aits-auth-expired',()=>images.clear());

/** Images require the same staff JWT as drafts; never place a bearer token in an image URL. */
export default function StudioImage({
  path,
  alt,
  priority=false,
}: {
  path: string;
  alt: string;
  priority?: boolean;
}) {
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt,setAttempt]=useState(0);
  const container = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;
    setSource("");
    setFailed(false);
    if (!/^\/media\/[a-f0-9]{32}\.jpg$/.test(path)) {
      setFailed(true);
      return;
    }
    const load = () =>
      images.load(path,{priority,fresh:attempt>0})
        .then((blob) => {
          if (!active) return;
          objectUrl = URL.createObjectURL(blob);
          setSource(objectUrl);
        })
        .catch((error: { status?: number; retryAfterMs?: number }) => {
          if (!active) return;
          if ((!error.status || error.status === 429 || error.status >= 500) && retries++ < 1) {
            retryTimer = setTimeout(load, error.status===429?Math.max(1000,Math.min(error.retryAfterMs||5000,30000)):1500);
          } else setFailed(true);
        });
    let observer: IntersectionObserver | undefined;
    if (priority || typeof IntersectionObserver === "undefined") void load();
    else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            void load();
          }
        },
        { rootMargin: "500px" },
      );
      if (container.current) observer.observe(container.current);
    }
    return () => {
      active = false;
      observer?.disconnect();
      if (retryTimer) clearTimeout(retryTimer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path,attempt,priority]);
  return (
    <span ref={container} className="studio-image">
      {failed ? <span className="image-error" role="button" tabIndex={0} onClick={e=>{e.stopPropagation();setAttempt(a=>a+1);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();setAttempt(a=>a+1);}}}>Image unavailable · Retry / โหลดภาพไม่ได้ · ลองใหม่</span> : source ? (
        <img src={source} alt={alt} decoding="async" onError={()=>setFailed(true)} />
      ) : (
        <span role="status" aria-label={alt}>Loading image… / กำลังโหลดภาพ…</span>
      )}
    </span>
  );
}
