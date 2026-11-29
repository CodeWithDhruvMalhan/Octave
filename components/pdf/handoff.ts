"use client";

/** Passes files from one PDF tool to another, for example from the studio home page. */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { toolHref, type ToolId } from "@/lib/pdf/tools";

const inbox = new Map<ToolId, File[]>();

/** Opens a tool with these files already added. */
export function useSendFiles() {
  const router = useRouter();
  return useCallback(
    (tool: ToolId, files: File[]) => {
      inbox.set(tool, files);
      router.push(toolHref(tool));
    },
    [router],
  );
}

export function useIncomingFiles(tool: ToolId, handle: (files: File[]) => void) {
  const latest = useRef(handle);
  latest.current = handle;
  useEffect(() => {
    const files = inbox.get(tool);
    if (!files) return;
    inbox.delete(tool);
    latest.current(files);
  }, [tool]);
}
