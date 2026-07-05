"use client";

import { useEffect, useRef, useState } from "react";
import { getWsUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

interface LogViewerProps {
  deploymentId?: string;
  staticLogs?: string;
  className?: string;
}

export function LogViewer({ deploymentId, staticLogs, className }: LogViewerProps) {
  const [logs, setLogs] = useState(staticLogs ?? "");
  const [connected, setConnected] = useState(false);
  const [done, setDone] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (staticLogs) setLogs(staticLogs);
  }, [staticLogs]);

  useEffect(() => {
    if (!deploymentId) return;

    setLogs("");
    setDone(false);
    const ws = new WebSocket(getWsUrl(deploymentId));

    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "log") setLogs((prev) => prev + msg.data);
      if (msg.type === "done") setDone(true);
    };

    return () => ws.close();
  }, [deploymentId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {deploymentId && (
          <>
            <span className={cn("h-2 w-2 rounded-full", connected ? "bg-green-500" : "bg-gray-400")} />
            {done ? "Completed" : connected ? "Live" : "Connecting..."}
          </>
        )}
      </div>
      <pre className="h-96 overflow-auto rounded-md border bg-black p-4 font-mono text-xs text-green-400 whitespace-pre-wrap">
        {logs || "Waiting for logs..."}
        <div ref={bottomRef} />
      </pre>
    </div>
  );
}
