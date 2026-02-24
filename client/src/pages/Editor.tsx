import { useState, useEffect, useCallback, useRef, useMemo, memo } from "react";
import { TimeStore, useTimeStoreMs } from "@/lib/timeStore";
import { useParams, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ProjectHeader } from "@/components/ProjectHeader";
import { SectionList } from "@/components/SectionList";
import { LineEditor } from "@/components/LineEditor";
import { AudioControls } from "@/components/AudioControls";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { toast } from "sonner";
import { isUnauthorizedError } from "@/lib/auth-utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { List, FileText, Headphones } from "lucide-react";

type PendingLineUpdate = {
  startMs?: number | null;
  endMs?: number | null;
  text?: string;
  needsReview?: boolean;
};

interface Project {
  id: string;
  userId: string;
  title: string;
  audioFilename: string;
  audioStorageKey: string | null;
  audioDurationMs: number | null;
  createdAt: string;
  updatedAt: string;
}

interface Section {
  id: string;
  projectId: string;
  title: string;
  startMs: number | null;
  endMs: number | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

interface Subsection {
  id: string;
  sectionId: string;
  projectId: string;
  title: string;
  startMs: number | null;
  endMs: number | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

interface Line {
  id: string;
  projectId: string;
  sectionId: string;
  subsectionId: string | null;
  text: string;
  startMs: number | null;
  endMs: number | null;
  position: number;
  needsReview: boolean;
  createdAt: string;
  updatedAt: string;
}

function encodeWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const headerSize = 44;
  const arrayBuffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

const MobileTimeBar = memo(function MobileTimeBar({
  timeStore,
  durationMs,
}: {
  timeStore: TimeStore;
  durationMs: number;
}) {
  const currentTimeMs = useTimeStoreMs(timeStore);
  const progress = durationMs > 0 ? (currentTimeMs / durationMs) * 100 : 0;
  return (
    <>
      <div className="flex-1 max-w-xs">
        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <span className="text-xs text-muted-foreground font-mono min-w-[3rem] text-center">
        {Math.floor(currentTimeMs / 60000)}:{String(Math.floor((currentTimeMs % 60000) / 1000)).padStart(2, "0")}
      </span>
    </>
  );
});

export default function Editor() {
  const params = useParams<{ projectId: string }>();
  const [, navigate] = useLocation();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();

  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [showNeedsReviewOnly, setShowNeedsReviewOnly] = useState(false);
  const [mobileTab, setMobileTab] = useState<"sections" | "lines" | "audio">("lines");

  const timeStoreRef = useRef(new TimeStore());
  const currentTimeMsRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [isLooping, setIsLooping] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [audioDuration, setAudioDuration] = useState(0);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [isSlicingAudio, setIsSlicingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  const pendingLineUpdatesRef = useRef<Map<string, PendingLineUpdate>>(new Map());
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [localLineOverrides, setLocalLineOverrides] = useState<Map<string, PendingLineUpdate>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastDisplayUpdateRef = useRef<number>(0);
  
  const isPlayingRef = useRef(false);
  const isLoopingRef = useRef(false);
  const activeLineDataRef = useRef<{ startMs: number | null; endMs: number | null } | null>(null);
  const activeLineIdRef = useRef<string | null>(null);
  const linesRef = useRef<Line[]>([]);

  const decodedAudioRef = useRef<AudioBuffer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const setTimeImmediate = useCallback((ms: number) => {
    currentTimeMsRef.current = ms;
    timeStoreRef.current.setTime(ms);
  }, []);

  const playAudioAt = useCallback((timeMs: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    
    audio.currentTime = timeMs / 1000;
    setTimeImmediate(timeMs);
    
    if (audio.readyState >= 2) {
      audio.play().catch((err) => {
        console.error("Error playing audio:", err);
        toast.error("Could not play audio");
        setIsPlaying(false);
      });
      setIsPlaying(true);
    } else {
      const handleCanPlay = () => {
        audio.currentTime = timeMs / 1000;
        audio.play().catch((err) => {
          console.error("Error playing audio:", err);
          toast.error("Could not play audio");
          setIsPlaying(false);
        });
        audio.removeEventListener("canplay", handleCanPlay);
      };
      audio.addEventListener("canplay", handleCanPlay);
      setIsPlaying(true);
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      if (audio.paused) {
        audio.play().catch((err) => {
          console.error("Error resuming audio:", err);
          setIsPlaying(false);
        });
      }
    } else {
      audio.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  
  useEffect(() => {
    isLoopingRef.current = isLooping;
  }, [isLooping]);

  useEffect(() => {
    activeLineIdRef.current = activeLineId;
  }, [activeLineId]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      toast.error("Please log in to continue");
      setTimeout(() => {
        window.location.href = "/api/login";
      }, 500);
    }
  }, [isAuthenticated, authLoading]);

  const { data: project, isLoading: projectLoading, error: projectError } = useQuery<Project>({
    queryKey: ["project", params.projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${params.projectId}`, {
        credentials: "include",
      });
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error("Project not found");
        }
        throw new Error(await res.text());
      }
      return res.json();
    },
    enabled: !!params.projectId && isAuthenticated,
  });

  const { data: sections = [], isLoading: sectionsLoading } = useQuery<Section[]>({
    queryKey: ["sections", params.projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${params.projectId}/sections`, {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    enabled: !!params.projectId && isAuthenticated,
  });

  const { data: subsections = [] } = useQuery<Subsection[]>({
    queryKey: ["subsections", params.projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${params.projectId}/subsections`, {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    enabled: !!params.projectId && isAuthenticated,
  });

  const { data: serverLines = [], isLoading: linesLoading } = useQuery<Line[]>({
    queryKey: ["lines", params.projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${params.projectId}/lines`, {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    enabled: !!params.projectId && isAuthenticated,
  });

  const lines = useMemo(() => {
    if (localLineOverrides.size === 0) return serverLines;
    return serverLines.map(line => {
      const override = localLineOverrides.get(line.id);
      if (!override) return line;
      return {
        ...line,
        startMs: override.startMs !== undefined ? override.startMs : line.startMs,
        endMs: override.endMs !== undefined ? override.endMs : line.endMs,
        text: override.text !== undefined ? override.text : line.text,
        needsReview: override.needsReview !== undefined ? override.needsReview : line.needsReview,
      };
    });
  }, [serverLines, localLineOverrides]);

  const filteredLines = useMemo(() => {
    return showNeedsReviewOnly ? lines.filter((l) => l.needsReview) : lines;
  }, [lines, showNeedsReviewOnly]);

  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  useEffect(() => {
    if (!activeLineId) {
      activeLineDataRef.current = null;
      return;
    }
    const activeLine = lines.find((l) => l.id === activeLineId);
    if (activeLine) {
      activeLineDataRef.current = {
        startMs: activeLine.startMs,
        endMs: activeLine.endMs,
      };
    }
  }, [activeLineId, lines]);

  const flushPendingUpdates = useCallback(async () => {
    const updates = Array.from(pendingLineUpdatesRef.current.entries());
    if (updates.length === 0) return;
    
    const savingUpdates = updates.map(([lineId, changes]) => ({
      lineId,
      changes,
      originalRef: changes,
    }));
    
    const savePromises = savingUpdates.map(async ({ lineId, changes, originalRef }) => {
      try {
        const res = await fetch(`/api/lines/${lineId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(changes),
        });
        if (!res.ok) {
          throw new Error(await res.text());
        }
        return { lineId, changes, originalRef, success: true };
      } catch (error) {
        console.error(`Failed to save line ${lineId}:`, error);
        return { lineId, changes, originalRef, success: false, error };
      }
    });
    
    const results = await Promise.all(savePromises);
    const successes = results.filter(r => r.success);
    const failures = results.filter(r => !r.success);
    
    const currentSuccesses = successes.filter(({ lineId, originalRef }) => {
      const currentEntry = pendingLineUpdatesRef.current.get(lineId);
      return currentEntry === originalRef;
    });
    
    currentSuccesses.forEach(({ lineId }) => {
      pendingLineUpdatesRef.current.delete(lineId);
    });
    
    if (currentSuccesses.length > 0) {
      queryClient.setQueryData<Line[]>(["lines", params.projectId], (oldLines) => {
        if (!oldLines) return oldLines;
        return oldLines.map(line => {
          const saved = currentSuccesses.find(s => s.lineId === line.id);
          if (!saved) return line;
          const { changes } = saved;
          return {
            ...line,
            startMs: changes.startMs !== undefined ? changes.startMs : line.startMs,
            endMs: changes.endMs !== undefined ? changes.endMs : line.endMs,
            text: changes.text !== undefined ? changes.text : line.text,
            needsReview: changes.needsReview !== undefined ? changes.needsReview : line.needsReview,
          };
        });
      });
      setLocalLineOverrides(prev => {
        const next = new Map(prev);
        currentSuccesses.forEach(({ lineId }) => {
          next.delete(lineId);
        });
        return next;
      });
    }
    
    const hasPendingItems = pendingLineUpdatesRef.current.size > 0;
    
    if (failures.length > 0) {
      toast.error(`Failed to save ${failures.length} timestamp(s). Will retry...`);
    }
    
    if (hasPendingItems) {
      setHasUnsavedChanges(true);
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      saveTimeoutRef.current = setTimeout(() => {
        flushPendingUpdates();
      }, failures.length > 0 ? 3000 : 1000);
    } else {
      setHasUnsavedChanges(false);
    }
  }, [params.projectId, queryClient]);

  const scheduleSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      flushPendingUpdates();
    }, 1000);
    setHasUnsavedChanges(true);
  }, [flushPendingUpdates]);

  const updateLineOptimistically = useCallback((lineId: string, updates: PendingLineUpdate) => {
    setLocalLineOverrides(prev => {
      const next = new Map(prev);
      const existing = next.get(lineId) || {};
      next.set(lineId, { ...existing, ...updates });
      return next;
    });
    
    const existing = pendingLineUpdatesRef.current.get(lineId) || {};
    pendingLineUpdatesRef.current.set(lineId, { ...existing, ...updates });
    
    scheduleSave();
  }, [scheduleSave]);

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      if (pendingLineUpdatesRef.current.size > 0) {
        flushPendingUpdates();
      }
    };
  }, [flushPendingUpdates]);

  useEffect(() => {
    if (sections.length > 0 && !activeSectionId) {
      setActiveSectionId(sections[0].id);
    }
  }, [sections, activeSectionId]);

  useEffect(() => {
    if (serverLines.length > 0 && !activeLineId) {
      setActiveLineId(serverLines[0].id);
    }
  }, [serverLines, activeLineId]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const updateTime = () => {
      const audio = audioRef.current;
      if (!audio) {
        rafRef.current = requestAnimationFrame(updateTime);
        return;
      }
      
      if (!isPlayingRef.current) {
        return;
      }
      
      const currentMs = Math.round(audio.currentTime * 1000);
      currentTimeMsRef.current = currentMs;
      
      const now = performance.now();
      if (now - lastDisplayUpdateRef.current >= 250) {
        timeStoreRef.current.setTime(currentMs);
        lastDisplayUpdateRef.current = now;
      }
      
      if (isLoopingRef.current) {
        const lineData = activeLineDataRef.current;
        if (lineData && lineData.startMs !== null && lineData.endMs !== null) {
          if (currentMs >= lineData.endMs) {
            audio.currentTime = lineData.startMs / 1000;
            currentTimeMsRef.current = lineData.startMs;
            timeStoreRef.current.setTime(lineData.startMs);
            lastDisplayUpdateRef.current = now;
          }
        }
      }
      
      rafRef.current = requestAnimationFrame(updateTime);
    };

    rafRef.current = requestAnimationFrame(updateTime);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  useEffect(() => {
    if (projectError && isUnauthorizedError(projectError)) {
      toast.error("Session expired. Redirecting to login...");
      setTimeout(() => {
        window.location.href = "/api/login";
      }, 500);
    } else if (projectError) {
      toast.error("Failed to load project");
      setTimeout(() => navigate("/"), 1000);
    }
  }, [projectError, navigate]);

  const updateLineMutation = useMutation({
    mutationFn: async (data: { id: string; updates: Partial<Line> }) => {
      const res = await fetch(`/api/lines/${data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(data.updates),
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      setHasUnsavedChanges(false);
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to update line");
    },
  });

  const deleteLineMutation = useMutation({
    mutationFn: async (lineId: string) => {
      const res = await fetch(`/api/lines/${lineId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: (_, lineId) => {
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      if (activeLineId === lineId) {
        const currentIndex = lines.findIndex((l) => l.id === lineId);
        const nextLine = lines[currentIndex + 1] || lines[currentIndex - 1];
        setActiveLineId(nextLine?.id || null);
      }
      toast.success("Line deleted");
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to delete line");
    },
  });

  const insertLineMutation = useMutation({
    mutationFn: async (afterLineId: string) => {
      const res = await fetch(`/api/lines/${afterLineId}/insert-after`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ text: "" }),
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: (newLine: Line) => {
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      setActiveLineId(newLine.id);
      toast.success("New line inserted");
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to insert line");
    },
  });

  const addLinesToSectionMutation = useMutation({
    mutationFn: async ({ sectionId, texts }: { sectionId: string; texts: string[] }) => {
      const res = await fetch(`/api/sections/${sectionId}/lines`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ texts }),
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: (newLines: Line[]) => {
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      if (newLines.length > 0) {
        setActiveLineId(newLines[0].id);
      }
      toast.success(`${newLines.length} line${newLines.length === 1 ? '' : 's'} added`);
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to add lines");
    },
  });

  const updateSectionMutation = useMutation({
    mutationFn: async (data: { id: string; updates: Partial<Section> }) => {
      const res = await fetch(`/api/sections/${data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(data.updates),
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sections", params.projectId] });
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to update section");
    },
  });

  const createSectionMutation = useMutation({
    mutationFn: async ({ title, texts }: { title: string; texts?: string[] }) => {
      const res = await fetch(`/api/projects/${params.projectId}/sections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title, texts }),
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: (data: { section: Section; linesCreated: number }) => {
      queryClient.invalidateQueries({ queryKey: ["sections", params.projectId] });
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      setActiveSectionId(data.section.id);
      toast.success(`Section created with ${data.linesCreated} lines`);
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to create section");
    },
  });

  const deleteSectionMutation = useMutation({
    mutationFn: async (sectionId: string) => {
      const res = await fetch(`/api/sections/${sectionId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: (_, sectionId) => {
      queryClient.invalidateQueries({ queryKey: ["sections", params.projectId] });
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      queryClient.invalidateQueries({ queryKey: ["subsections", params.projectId] });
      if (activeSectionId === sectionId) {
        const remaining = sections.filter((s) => s.id !== sectionId);
        setActiveSectionId(remaining.length > 0 ? remaining[0].id : null);
      }
      toast.success("Section deleted");
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to delete section");
    },
  });

  const createSubsectionMutation = useMutation({
    mutationFn: async ({ sectionId, startLineId, endLinePosition, title }: {
      sectionId: string; startLineId: string; endLinePosition: number; title: string;
    }) => {
      const res = await fetch(`/api/sections/${sectionId}/create-subsection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ startLineId, endLinePosition, title }),
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subsections", params.projectId] });
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      toast.success("Subsection created");
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error("Failed to create subsection");
    },
  });

  const updateSubsectionMutation = useMutation({
    mutationFn: async (data: { id: string; updates: Partial<Subsection> }) => {
      const res = await fetch(`/api/subsections/${data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(data.updates),
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subsections", params.projectId] });
    },
    onError: () => {
      toast.error("Failed to update subsection");
    },
  });

  const deleteSubsectionMutation = useMutation({
    mutationFn: async (subsectionId: string) => {
      const res = await fetch(`/api/subsections/${subsectionId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subsections", params.projectId] });
      queryClient.invalidateQueries({ queryKey: ["lines", params.projectId] });
      toast.success("Subsection deleted (lines kept)");
    },
    onError: () => {
      toast.error("Failed to delete subsection");
    },
  });

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  const handleSectionClick = useCallback(
    (sectionId: string) => {
      setActiveSectionId(sectionId);
      const section = sections.find((s) => s.id === sectionId);
      if (section && section.startMs !== null) {
        const audio = audioRef.current;
        setTimeImmediate(section.startMs);
        if (audio) {
          audio.currentTime = section.startMs / 1000;
        }
      }
      const currentLines = linesRef.current;
      const firstLineInSection = currentLines.find((l) => l.sectionId === sectionId);
      if (firstLineInSection) {
        setActiveLineId(firstLineInSection.id);
      }
    },
    [sections, setTimeImmediate]
  );

  const handleLineSelect = useCallback(
    (lineId: string) => {
      setActiveLineId(lineId);
      const line = linesRef.current.find((l) => l.id === lineId);
      if (line && line.startMs !== null) {
        const audio = audioRef.current;
        setTimeImmediate(line.startMs);
        if (audio) {
          audio.currentTime = line.startMs / 1000;
        }
      }
    },
    [setTimeImmediate]
  );

  const handleLinePlay = useCallback(
    (lineId: string) => {
      setActiveLineId(lineId);
      const line = linesRef.current.find((l) => l.id === lineId);
      if (line && line.startMs !== null) {
        playAudioAt(line.startMs);
      }
    },
    [playAudioAt]
  );

  const handleLineTextChange = useCallback(
    (lineId: string, newText: string) => {
      updateLineMutation.mutate({ id: lineId, updates: { text: newText } });
    },
    [updateLineMutation]
  );

  const handleLineTimestampChange = useCallback(
    (lineId: string, field: "startMs" | "endMs", value: number | null) => {
      updateLineOptimistically(lineId, { [field]: value });
    },
    [updateLineOptimistically]
  );

  const handleLineReviewClear = useCallback(
    (lineId: string) => {
      updateLineOptimistically(lineId, { needsReview: false });
    },
    [updateLineOptimistically]
  );

  const handleLineDelete = useCallback(
    (lineId: string) => {
      deleteLineMutation.mutate(lineId);
    },
    [deleteLineMutation]
  );

  const handleLineInsert = useCallback(
    (afterLineId: string) => {
      insertLineMutation.mutate(afterLineId);
    },
    [insertLineMutation]
  );

  const handleSectionAddLines = useCallback(
    (sectionId: string, texts: string[]) => {
      addLinesToSectionMutation.mutate({ sectionId, texts });
    },
    [addLinesToSectionMutation]
  );

  const handleSectionTimestampChange = useCallback(
    (sectionId: string, field: "startMs" | "endMs", value: number | null) => {
      updateSectionMutation.mutate({ id: sectionId, updates: { [field]: value } });
    },
    [updateSectionMutation]
  );

  const handleSectionAdd = useCallback(
    (title: string, texts?: string[]) => {
      createSectionMutation.mutate({ title, texts });
    },
    [createSectionMutation]
  );

  const handleSectionRename = useCallback(
    (sectionId: string, newTitle: string) => {
      updateSectionMutation.mutate({ id: sectionId, updates: { title: newTitle } });
    },
    [updateSectionMutation]
  );

  const handleSectionDelete = useCallback(
    (sectionId: string) => {
      deleteSectionMutation.mutate(sectionId);
    },
    [deleteSectionMutation]
  );

  const handleCreateSubsection = useCallback(
    (sectionId: string, startLineId: string, endLinePosition: number, title: string) => {
      createSubsectionMutation.mutate({ sectionId, startLineId, endLinePosition, title });
    },
    [createSubsectionMutation]
  );

  const handleSubsectionRename = useCallback(
    (subsectionId: string, newTitle: string) => {
      updateSubsectionMutation.mutate({ id: subsectionId, updates: { title: newTitle } });
    },
    [updateSubsectionMutation]
  );

  const handleSubsectionDelete = useCallback(
    (subsectionId: string) => {
      deleteSubsectionMutation.mutate(subsectionId);
    },
    [deleteSubsectionMutation]
  );

  const handleSubsectionTimestampChange = useCallback(
    (subsectionId: string, field: "startMs" | "endMs", value: number | null) => {
      updateSubsectionMutation.mutate({ id: subsectionId, updates: { [field]: value } });
    },
    [updateSubsectionMutation]
  );

  const getDecodedAudio = useCallback(async (): Promise<AudioBuffer | null> => {
    if (decodedAudioRef.current) return decodedAudioRef.current;
    if (!project?.audioStorageKey) return null;

    const audioResponse = await fetch(project.audioStorageKey, { credentials: "include" });
    if (!audioResponse.ok) throw new Error("Failed to fetch audio file");
    const arrayBuffer = await audioResponse.arrayBuffer();

    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    decodedAudioRef.current = await audioCtxRef.current.decodeAudioData(arrayBuffer);
    return decodedAudioRef.current;
  }, [project?.audioStorageKey]);

  const exportAudioSlice = useCallback(async (startMs: number, endMs: number, filename: string) => {
    const decoded = await getDecodedAudio();
    if (!decoded || !audioCtxRef.current) {
      toast.error("Could not load audio for export");
      return;
    }

    const sampleRate = decoded.sampleRate;
    const numChannels = decoded.numberOfChannels;
    const startSample = Math.floor((startMs / 1000) * sampleRate);
    const endSample = Math.min(Math.floor((endMs / 1000) * sampleRate), decoded.length);
    const segmentLength = endSample - startSample;

    if (segmentLength <= 0) {
      toast.error("Invalid time range for export");
      return;
    }

    const segmentBuffer = audioCtxRef.current.createBuffer(numChannels, segmentLength, sampleRate);
    for (let ch = 0; ch < numChannels; ch++) {
      const sourceData = decoded.getChannelData(ch);
      const targetData = segmentBuffer.getChannelData(ch);
      for (let s = 0; s < segmentLength; s++) {
        targetData[s] = sourceData[startSample + s];
      }
    }

    const wavBlob = encodeWav(segmentBuffer);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [getDecodedAudio]);

  const handleSectionExportAudio = useCallback(
    async (sectionId: string) => {
      const section = sections.find((s) => s.id === sectionId);
      if (!section || section.startMs === null || section.endMs === null) {
        toast.error("Section must have both start and end timestamps");
        return;
      }
      const toastId = toast.loading("Exporting section audio...");
      try {
        const sanitizedTitle = section.title.replace(/^##\s*/, "").replace(/[^a-zA-Z0-9\u0370-\u03FF\u1F00-\u1FFF_\- ]/g, "_").trim() || "section";
        await exportAudioSlice(section.startMs, section.endMs, `${sanitizedTitle}.wav`);
        toast.success("Section audio exported!", { id: toastId });
      } catch (error: any) {
        toast.error(error.message || "Failed to export audio", { id: toastId });
      }
    },
    [sections, exportAudioSlice]
  );

  const handleSubsectionExportAudio = useCallback(
    async (subsectionId: string) => {
      const sub = subsections.find((s) => s.id === subsectionId);
      if (!sub || sub.startMs === null || sub.endMs === null) {
        toast.error("Subsection must have both start and end timestamps");
        return;
      }
      const toastId = toast.loading("Exporting subsection audio...");
      try {
        const sanitizedTitle = sub.title.replace(/[^a-zA-Z0-9\u0370-\u03FF\u1F00-\u1FFF_\- ]/g, "_").trim() || "subsection";
        await exportAudioSlice(sub.startMs, sub.endMs, `${sanitizedTitle}.wav`);
        toast.success("Subsection audio exported!", { id: toastId });
      } catch (error: any) {
        toast.error(error.message || "Failed to export audio", { id: toastId });
      }
    },
    [subsections, exportAudioSlice]
  );

  const handleMarkStart = useCallback(() => {
    const lineId = activeLineIdRef.current;
    if (!lineId) return;
    const audio = audioRef.current;
    const preciseTimeMs = audio ? Math.round(audio.currentTime * 1000) : 0;
    updateLineOptimistically(lineId, { startMs: preciseTimeMs });
  }, [updateLineOptimistically]);

  const handleMarkEnd = useCallback(() => {
    const lineId = activeLineIdRef.current;
    if (!lineId) return;
    const currentLines = linesRef.current;
    const currentIndex = currentLines.findIndex((l) => l.id === lineId);

    const audio = audioRef.current;
    const preciseTimeMs = audio ? Math.round(audio.currentTime * 1000) : 0;
    updateLineOptimistically(lineId, { endMs: preciseTimeMs });

    if (currentIndex < currentLines.length - 1) {
      const nextLine = currentLines[currentIndex + 1];
      if (nextLine.startMs === null) {
        updateLineOptimistically(nextLine.id, { startMs: preciseTimeMs });
      }
      setActiveLineId(nextLine.id);
    }
  }, [updateLineOptimistically]);

  const handleSeek = useCallback(
    (ms: number) => {
      const audio = audioRef.current;
      const maxTime = audioDuration || project?.audioDurationMs || 300000;
      const clampedMs = Math.max(0, Math.min(ms, maxTime));
      setTimeImmediate(clampedMs);
      if (audio) {
        audio.currentTime = clampedMs / 1000;
      }
    },
    [project, audioDuration, setTimeImmediate]
  );

  const handleRewind = useCallback(() => {
    const audio = audioRef.current;
    const currentMs = audio ? Math.round(audio.currentTime * 1000) : 0;
    const newTime = Math.max(0, currentMs - 2000);
    setTimeImmediate(newTime);
    if (audio) {
      audio.currentTime = newTime / 1000;
    }
  }, [setTimeImmediate]);

  const handleFastForward = useCallback(() => {
    const audio = audioRef.current;
    const currentMs = audio ? Math.round(audio.currentTime * 1000) : 0;
    const maxMs = audioDuration;
    const newTime = Math.min(maxMs, currentMs + 2000);
    setTimeImmediate(newTime);
    if (audio) {
      audio.currentTime = newTime / 1000;
    }
  }, [audioDuration, setTimeImmediate]);

  const handlePlayPause = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  const handleLoopToggle = useCallback(() => {
    setIsLooping((prev) => !prev);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      switch (e.key) {
        case " ":
          e.preventDefault();
          setIsPlaying((prev) => !prev);
          break;
        case "ArrowLeft":
          e.preventDefault();
          handleRewind();
          break;
        case "ArrowRight":
          e.preventDefault();
          handleFastForward();
          break;
        case "[":
          e.preventDefault();
          setPlaybackSpeed((prev) => Math.max(0.5, prev - 0.25));
          break;
        case "]":
          e.preventDefault();
          setPlaybackSpeed((prev) => Math.min(2.0, prev + 0.25));
          break;
        case "s":
        case "S":
          e.preventDefault();
          handleMarkStart();
          break;
        case "e":
        case "E":
          e.preventDefault();
          handleMarkEnd();
          break;
        case "ArrowUp":
          e.preventDefault();
          {
            const currentLineId = activeLineIdRef.current;
            const currentLines = linesRef.current;
            if (currentLineId) {
              const currentIndex = currentLines.findIndex((l) => l.id === currentLineId);
              if (currentIndex > 0) {
                handleLineSelect(currentLines[currentIndex - 1].id);
              }
            }
          }
          break;
        case "ArrowDown":
          e.preventDefault();
          {
            const currentLineId = activeLineIdRef.current;
            const currentLines = linesRef.current;
            if (currentLineId) {
              const currentIndex = currentLines.findIndex((l) => l.id === currentLineId);
              if (currentIndex < currentLines.length - 1) {
                handleLineSelect(currentLines[currentIndex + 1].id);
              }
            }
          }
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleRewind,
    handleFastForward,
    handleMarkStart,
    handleMarkEnd,
    handleLineSelect,
  ]);

  const handleExport = useCallback(() => {
    if (!params.projectId) return;
    window.open(`/api/projects/${params.projectId}/export/yaml`, "_blank");
    toast.success("YAML manifest exported!");
  }, [params.projectId]);

  const handleExportText = useCallback(() => {
    if (!params.projectId) return;
    window.open(`/api/projects/${params.projectId}/export/text`, "_blank");
    toast.success("Labeled text exported!");
  }, [params.projectId]);

  const handleExportJson = useCallback(() => {
    if (!params.projectId) return;
    window.open(`/api/projects/${params.projectId}/export/json`, "_blank");
    toast.success("Project exported as .logion.json!");
  }, [params.projectId]);

  const handleSliceAudio = useCallback(async () => {
    if (!project?.audioStorageKey || !lines || lines.length === 0) return;

    const timedLines = lines
      .filter((l) => l.startMs != null && l.endMs != null && l.startMs < l.endMs)
      .sort((a, b) => a.position - b.position);
    if (timedLines.length === 0) {
      toast.error("No lines have both start and end timestamps set. Mark timestamps on your lines first.");
      return;
    }

    setIsSlicingAudio(true);
    const toastId = toast.loading(`Slicing ${timedLines.length} audio segments...`);
    let audioCtx: AudioContext | null = null;

    try {
      const decoded = await getDecodedAudio();
      if (!decoded) throw new Error("Failed to decode audio");
      audioCtx = audioCtxRef.current;

      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();

      const sampleRate = decoded.sampleRate;
      const numChannels = decoded.numberOfChannels;

      for (let i = 0; i < timedLines.length; i++) {
        const line = timedLines[i];
        const startSample = Math.floor((line.startMs! / 1000) * sampleRate);
        const endSample = Math.min(Math.floor((line.endMs! / 1000) * sampleRate), decoded.length);
        const segmentLength = endSample - startSample;

        if (segmentLength <= 0) continue;

        const segmentBuffer = audioCtx!.createBuffer(numChannels, segmentLength, sampleRate);
        for (let ch = 0; ch < numChannels; ch++) {
          const sourceData = decoded.getChannelData(ch);
          const targetData = segmentBuffer.getChannelData(ch);
          for (let s = 0; s < segmentLength; s++) {
            targetData[s] = sourceData[startSample + s];
          }
        }

        const wavBlob = encodeWav(segmentBuffer);
        const lineText = line.text.slice(0, 40).replace(/[^a-zA-Z0-9\u0370-\u03FF\u1F00-\u1FFF ]/g, "").trim() || `line_${line.position}`;
        const filename = `${String(line.position).padStart(3, "0")}_${lineText}.wav`;
        zip.file(filename, wavBlob);
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${project.title.replace(/[^a-zA-Z0-9\u0370-\u03FF\u1F00-\u1FFF_\- ]/g, "_")}_segments.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(`${timedLines.length} audio segments exported!`, { id: toastId });
    } catch (error: any) {
      console.error("Slice audio error:", error);
      toast.error(error.message || "Failed to slice audio segments", { id: toastId });
    } finally {
      setIsSlicingAudio(false);
    }
  }, [project, lines, getDecodedAudio]);

  const handleAudioUpload = useCallback(async (file: File) => {
    if (!params.projectId) return;
    
    setIsUploadingAudio(true);
    try {
      const urlResponse = await fetch("/api/uploads/request-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          contentType: file.type,
        }),
      });

      if (!urlResponse.ok) {
        throw new Error("Failed to get upload URL");
      }

      const { uploadURL, objectPath } = await urlResponse.json();

      const uploadResponse = await fetch(uploadURL, {
        method: "PUT",
        body: file,
        headers: {
          "Content-Type": file.type,
        },
      });

      if (!uploadResponse.ok) {
        throw new Error("Failed to upload audio file");
      }

      const audioEl = document.createElement("audio");
      audioEl.src = URL.createObjectURL(file);
      await new Promise<void>((resolve) => {
        audioEl.onloadedmetadata = () => resolve();
      });
      const durationMs = Math.round(audioEl.duration * 1000);
      URL.revokeObjectURL(audioEl.src);

      const updateResponse = await fetch(`/api/projects/${params.projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          audioFilename: file.name,
          audioStorageKey: objectPath,
          audioDurationMs: durationMs,
        }),
      });

      if (!updateResponse.ok) {
        throw new Error("Failed to update project with audio info");
      }

      decodedAudioRef.current = null;
      queryClient.invalidateQueries({ queryKey: ["project", params.projectId] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Audio file uploaded successfully!");
    } catch (error: any) {
      console.error("Audio upload error:", error);
      toast.error(error.message || "Failed to upload audio");
    } finally {
      setIsUploadingAudio(false);
    }
  }, [params.projectId, queryClient]);

  if (authLoading || projectLoading || sectionsLoading || linesLoading) {
    return (
      <div className="h-screen bg-background grain flex items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading project...</p>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="h-screen bg-background grain flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground">Project not found</p>
        </div>
      </div>
    );
  }

  const audioSrc = project.audioStorageKey || "";

  return (
    <div className="h-screen flex flex-col bg-background grain">
      {audioSrc && (
        <audio
          ref={audioRef}
          src={audioSrc}
          preload="auto"
          className="hidden"
          onError={(e) => {
            console.error("Audio error:", e);
            toast.error("Failed to load audio file");
          }}
          onCanPlay={() => console.log("Audio can play")}
          onPlay={() => console.log("Audio started playing")}
          onLoadedMetadata={(e) => {
            const audio = e.currentTarget;
            setAudioDuration(Math.floor(audio.duration * 1000));
          }}
          onEnded={() => setIsPlaying(false)}
        />
      )}
      <ProjectHeader
        project={project}
        hasUnsavedChanges={hasUnsavedChanges}
        showNeedsReviewOnly={showNeedsReviewOnly}
        isUploadingAudio={isUploadingAudio}
        isSlicingAudio={isSlicingAudio}
        onToggleFilter={() => setShowNeedsReviewOnly((prev) => !prev)}
        onExport={handleExport}
        onExportText={handleExportText}
        onExportJson={handleExportJson}
        onSliceAudio={handleSliceAudio}
        onAudioUpload={handleAudioUpload}
      />

      {isMobile ? (
        <>
          <div className="flex-1 overflow-hidden pb-36">
            {mobileTab === "sections" && (
              <SectionList
                sections={sections}
                lines={lines}
                activeSectionId={activeSectionId}
                onSectionClick={(sectionId) => {
                  handleSectionClick(sectionId);
                  setMobileTab("lines");
                }}
                onSectionTimestampChange={handleSectionTimestampChange}
                onSectionAdd={handleSectionAdd}
                onSectionRename={handleSectionRename}
                onSectionDelete={handleSectionDelete}
                onSectionExportAudio={handleSectionExportAudio}
              />
            )}

            {mobileTab === "lines" && (
              <LineEditor
                lines={filteredLines}
                sections={sections}
                subsections={subsections}
                activeLineId={activeLineId}
                activeSectionId={activeSectionId}
                onLineSelect={handleLineSelect}
                onLinePlay={handleLinePlay}
                onLineTextChange={handleLineTextChange}
                onLineTimestampChange={handleLineTimestampChange}
                onLineDelete={handleLineDelete}
                onLineInsert={handleLineInsert}
                onLineReviewClear={handleLineReviewClear}
                onSectionAddLines={handleSectionAddLines}
                onCreateSubsection={handleCreateSubsection}
                onSubsectionRename={handleSubsectionRename}
                onSubsectionDelete={handleSubsectionDelete}
                onSubsectionTimestampChange={handleSubsectionTimestampChange}
                onSubsectionExportAudio={handleSubsectionExportAudio}
              />
            )}

            {mobileTab === "audio" && (
              <div className="h-full p-4 bg-background overflow-auto">
                <AudioControls
                  timeStore={timeStoreRef.current}
                  durationMs={audioDuration || project.audioDurationMs || 300000}
                  isPlaying={isPlaying}
                  playbackSpeed={playbackSpeed}
                  isLooping={isLooping}
                  onPlayPause={handlePlayPause}
                  onSeek={handleSeek}
                  onRewind={handleRewind}
                  onSpeedChange={setPlaybackSpeed}
                  onLoopToggle={handleLoopToggle}
                  onMarkStart={handleMarkStart}
                  onMarkEnd={handleMarkEnd}
                />

                <div className="mt-6 p-4 bg-card border border-border rounded-xl">
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    Current Selection
                  </h3>
                  {activeLineId && (
                    <div className="space-y-2">
                      <p className="font-greek text-base text-foreground leading-relaxed">
                        {lines.find((l) => l.id === activeLineId)?.text}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>
                          Line {lines.find((l) => l.id === activeLineId)?.position}
                        </span>
                        <span>•</span>
                        <span>
                          Section:{" "}
                          {sections
                            .find((s) => s.id === activeSectionId)
                            ?.title.replace(/^##\s*/, "")}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-border z-30 pb-[env(safe-area-inset-bottom)]">
            <div className="px-3 py-2 border-b border-border bg-card/95 backdrop-blur-sm">
              <div className="flex items-center justify-center gap-4">
                <button
                  data-testid="mobile-play-pause"
                  onClick={handlePlayPause}
                  className="h-10 w-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-lg"
                >
                  {isPlaying ? (
                    <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
                      <rect x="6" y="4" width="4" height="16" />
                      <rect x="14" y="4" width="4" height="16" />
                    </svg>
                  ) : (
                    <svg className="h-5 w-5 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  )}
                </button>
                <MobileTimeBar
                  timeStore={timeStoreRef.current}
                  durationMs={audioDuration || project.audioDurationMs || 300000}
                />
              </div>
            </div>

            <div className="flex">
              <button
                data-testid="mobile-tab-sections"
                onClick={() => setMobileTab("sections")}
                className={`flex-1 py-3 flex flex-col items-center gap-1 transition-colors ${
                  mobileTab === "sections"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="h-5 w-5" />
                <span className="text-xs font-medium">Sections</span>
              </button>
              <button
                data-testid="mobile-tab-lines"
                onClick={() => setMobileTab("lines")}
                className={`flex-1 py-3 flex flex-col items-center gap-1 transition-colors ${
                  mobileTab === "lines"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileText className="h-5 w-5" />
                <span className="text-xs font-medium">Lines</span>
              </button>
              <button
                data-testid="mobile-tab-audio"
                onClick={() => setMobileTab("audio")}
                className={`flex-1 py-3 flex flex-col items-center gap-1 transition-colors ${
                  mobileTab === "audio"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Headphones className="h-5 w-5" />
                <span className="text-xs font-medium">Audio</span>
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-hidden">
          <ResizablePanelGroup direction="horizontal">
            <ResizablePanel defaultSize={20} minSize={15} maxSize={30}>
              <SectionList
                sections={sections}
                lines={lines}
                activeSectionId={activeSectionId}
                onSectionClick={handleSectionClick}
                onSectionTimestampChange={handleSectionTimestampChange}
                onSectionAdd={handleSectionAdd}
                onSectionRename={handleSectionRename}
                onSectionDelete={handleSectionDelete}
                onSectionExportAudio={handleSectionExportAudio}
              />
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel defaultSize={50} minSize={30}>
              <LineEditor
                lines={filteredLines}
                sections={sections}
                subsections={subsections}
                activeLineId={activeLineId}
                activeSectionId={activeSectionId}
                onLineSelect={handleLineSelect}
                onLinePlay={handleLinePlay}
                onLineTextChange={handleLineTextChange}
                onLineTimestampChange={handleLineTimestampChange}
                onLineDelete={handleLineDelete}
                onLineInsert={handleLineInsert}
                onLineReviewClear={handleLineReviewClear}
                onSectionAddLines={handleSectionAddLines}
                onCreateSubsection={handleCreateSubsection}
                onSubsectionRename={handleSubsectionRename}
                onSubsectionDelete={handleSubsectionDelete}
                onSubsectionTimestampChange={handleSubsectionTimestampChange}
                onSubsectionExportAudio={handleSubsectionExportAudio}
              />
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel defaultSize={30} minSize={20}>
              <div className="h-full flex flex-col bg-card border-l border-border overflow-auto">
                <div className="p-4 border-b border-border">
                  <AudioControls
                    timeStore={timeStoreRef.current}
                    durationMs={audioDuration || project.audioDurationMs || 300000}
                    isPlaying={isPlaying}
                    playbackSpeed={playbackSpeed}
                    isLooping={isLooping}
                    onPlayPause={handlePlayPause}
                    onSeek={handleSeek}
                    onRewind={handleRewind}
                    onSpeedChange={setPlaybackSpeed}
                    onLoopToggle={handleLoopToggle}
                    onMarkStart={handleMarkStart}
                    onMarkEnd={handleMarkEnd}
                  />
                </div>

                <div className="p-4">
                  <div className="p-4 bg-muted/30 border border-border rounded-xl">
                    <h3 className="text-sm font-semibold text-foreground mb-3">
                      Current Selection
                    </h3>
                    {activeLineId && (
                      <div className="space-y-2">
                        <p className="font-greek text-base text-foreground leading-relaxed">
                          {lines.find((l) => l.id === activeLineId)?.text}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>
                            Line {lines.find((l) => l.id === activeLineId)?.position}
                          </span>
                          <span>•</span>
                          <span>
                            Section:{" "}
                            {sections
                              .find((s) => s.id === activeSectionId)
                              ?.title.replace(/^##\s*/, "")}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 p-4 bg-muted/30 border border-border rounded-xl">
                    <h3 className="text-sm font-semibold text-foreground mb-2">
                      Keyboard Shortcuts
                    </h3>
                    <div className="space-y-1 text-xs text-muted-foreground">
                      <div className="flex justify-between">
                        <span>Play/Pause</span>
                        <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">
                          Space
                        </kbd>
                      </div>
                      <div className="flex justify-between">
                        <span>Mark Start</span>
                        <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">
                          S
                        </kbd>
                      </div>
                      <div className="flex justify-between">
                        <span>Mark End + Next</span>
                        <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">
                          E
                        </kbd>
                      </div>
                      <div className="flex justify-between">
                        <span>Rewind 2s</span>
                        <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">
                          ←
                        </kbd>
                      </div>
                      <div className="flex justify-between">
                        <span>Speed ±</span>
                        <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">
                          [ ]
                        </kbd>
                      </div>
                      <div className="flex justify-between">
                        <span>Navigate Lines</span>
                        <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">
                          ↑ ↓
                        </kbd>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      )}
    </div>
  );
}
