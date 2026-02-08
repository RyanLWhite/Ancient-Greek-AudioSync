import { useState, useEffect, useCallback, useRef, useMemo } from "react";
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

interface Line {
  id: string;
  projectId: string;
  sectionId: string;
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

  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [isLooping, setIsLooping] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [audioDuration, setAudioDuration] = useState(0);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [isSlicingAudio, setIsSlicingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  // Optimistic updates: local pending changes that haven't been saved yet
  const pendingLineUpdatesRef = useRef<Map<string, PendingLineUpdate>>(new Map());
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [localLineOverrides, setLocalLineOverrides] = useState<Map<string, PendingLineUpdate>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastTimeUpdateRef = useRef<number>(0);
  
  // Refs to track current state values - avoids stale closures in rAF loop
  const isPlayingRef = useRef(false);
  const isLoopingRef = useRef(false);
  const activeLineDataRef = useRef<{ startMs: number | null; endMs: number | null } | null>(null);

  // Synchronous play helper - starts audio immediately without waiting for React re-render
  // This is critical for precise timing between timestamps and actual playback
  const playAudioAt = useCallback((timeMs: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    
    // Set time and start playback synchronously
    audio.currentTime = timeMs / 1000;
    setCurrentTimeMs(timeMs);
    
    if (audio.readyState >= 2) {
      // Audio is ready - play immediately
      audio.play().catch((err) => {
        console.error("Error playing audio:", err);
        toast.error("Could not play audio");
        setIsPlaying(false);
      });
      setIsPlaying(true);
    } else {
      // Audio not ready - wait for canplay then play
      const handleCanPlay = () => {
        audio.currentTime = timeMs / 1000; // Re-apply seek after buffering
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

  // Pause/resume sync - handles pause and resume from current position
  // Note: seeking to a specific time and playing is handled by playAudioAt() in handlers
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      // Resume playback from current position (no seek needed)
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

  // Keep refs synced with state for use in rAF loop (avoids stale closures)
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  
  useEffect(() => {
    isLoopingRef.current = isLooping;
  }, [isLooping]);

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

  // Merge server lines with local optimistic updates for instant UI feedback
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
      };
    });
  }, [serverLines, localLineOverrides]);

  // Keep activeLineDataRef updated with latest timestamps (including optimistic updates)
  // This allows the looping logic to always use current values without stale closures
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

  // Debounced save function - batches pending updates and saves them
  const flushPendingUpdates = useCallback(async () => {
    const updates = Array.from(pendingLineUpdatesRef.current.entries());
    if (updates.length === 0) return;
    
    // Capture the exact objects we're saving so we can check for concurrent edits later
    const savingUpdates = updates.map(([lineId, changes]) => ({
      lineId,
      changes,
      originalRef: changes, // Keep reference to detect if it changed during save
    }));
    
    // Save all updates in parallel (don't clear pending yet - wait for results)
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
    
    // Check which saves are still "current" (no newer edits made during the save)
    const currentSuccesses = successes.filter(({ lineId, originalRef }) => {
      const currentEntry = pendingLineUpdatesRef.current.get(lineId);
      return currentEntry === originalRef;
    });
    const staleSuccesses = successes.filter(({ lineId, originalRef }) => {
      const currentEntry = pendingLineUpdatesRef.current.get(lineId);
      return currentEntry !== originalRef;
    });
    
    // Only remove items that haven't been modified since the save started
    currentSuccesses.forEach(({ lineId }) => {
      pendingLineUpdatesRef.current.delete(lineId);
    });
    // Stale successes: newer edits exist, keep them queued for next save
    
    // Only update cache for saves that are still current (no newer edits)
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
          };
        });
      });
      // Clear local overrides only for current saves
      setLocalLineOverrides(prev => {
        const next = new Map(prev);
        currentSuccesses.forEach(({ lineId }) => {
          next.delete(lineId);
        });
        return next;
      });
    }
    
    // Check if there are still pending items (failures or concurrent edits)
    const hasPendingItems = pendingLineUpdatesRef.current.size > 0;
    
    if (failures.length > 0) {
      toast.error(`Failed to save ${failures.length} timestamp(s). Will retry...`);
    }
    
    if (hasPendingItems) {
      // Still have items to save - schedule retry
      setHasUnsavedChanges(true);
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      saveTimeoutRef.current = setTimeout(() => {
        flushPendingUpdates();
      }, failures.length > 0 ? 3000 : 1000); // Longer delay for failures
    } else {
      // All saves succeeded and no new edits
      setHasUnsavedChanges(false);
    }
  }, [params.projectId, queryClient]);

  // Schedule debounced save
  const scheduleSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      flushPendingUpdates();
    }, 1000); // Save after 1 second of inactivity
    setHasUnsavedChanges(true);
  }, [flushPendingUpdates]);

  // Optimistic update helper for timestamps
  const updateLineOptimistically = useCallback((lineId: string, updates: PendingLineUpdate) => {
    // Update local state immediately for instant feedback
    setLocalLineOverrides(prev => {
      const next = new Map(prev);
      const existing = next.get(lineId) || {};
      next.set(lineId, { ...existing, ...updates });
      return next;
    });
    
    // Queue for batched save
    const existing = pendingLineUpdatesRef.current.get(lineId) || {};
    pendingLineUpdatesRef.current.set(lineId, { ...existing, ...updates });
    
    // Schedule debounced save
    scheduleSave();
  }, [scheduleSave]);

  // Cleanup on unmount - flush any pending saves
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      // Flush synchronously on unmount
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

  // High-frequency audio loop using requestAnimationFrame
  // Uses refs to avoid stale closures and throttles time state updates to reduce re-renders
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
      
      // Check if still playing using ref (avoids stale closure)
      if (!isPlayingRef.current) {
        return; // Stop the loop
      }
      
      const currentMs = Math.round(audio.currentTime * 1000);
      
      // Throttle time state updates to ~20fps (every 50ms) to reduce React re-renders
      // This keeps UI responsive while still showing smooth playback progress
      const now = performance.now();
      if (now - lastTimeUpdateRef.current >= 50) {
        setCurrentTimeMs(currentMs);
        lastTimeUpdateRef.current = now;
      }
      
      // Handle line looping at full 60fps for precise loop points
      // Uses refs to always read latest values (including optimistic updates)
      if (isLoopingRef.current) {
        const lineData = activeLineDataRef.current;
        if (lineData && lineData.startMs !== null && lineData.endMs !== null) {
          if (currentMs >= lineData.endMs) {
            audio.currentTime = lineData.startMs / 1000;
            // Force immediate time state update after loop
            setCurrentTimeMs(lineData.startMs);
            lastTimeUpdateRef.current = now;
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
        setTimeout(() => {
          window.location.href = "/api/login";
        }, 500);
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
        setTimeout(() => {
          window.location.href = "/api/login";
        }, 500);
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
        setTimeout(() => {
          window.location.href = "/api/login";
        }, 500);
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
        setTimeout(() => {
          window.location.href = "/api/login";
        }, 500);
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
        setTimeout(() => {
          window.location.href = "/api/login";
        }, 500);
        return;
      }
      toast.error("Failed to update section");
    },
  });

  // Sync playback speed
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
        setCurrentTimeMs(section.startMs);
        if (audio) {
          audio.currentTime = section.startMs / 1000;
        }
      }
      const firstLineInSection = lines.find((l) => l.sectionId === sectionId);
      if (firstLineInSection) {
        setActiveLineId(firstLineInSection.id);
      }
    },
    [sections, lines]
  );

  const handleLineSelect = useCallback(
    (lineId: string) => {
      setActiveLineId(lineId);
      const line = lines.find((l) => l.id === lineId);
      if (line && line.startMs !== null) {
        const audio = audioRef.current;
        setCurrentTimeMs(line.startMs);
        if (audio) {
          audio.currentTime = line.startMs / 1000;
        }
      }
    },
    [lines]
  );

  const handleLinePlay = useCallback(
    (lineId: string) => {
      setActiveLineId(lineId);
      const line = lines.find((l) => l.id === lineId);
      if (line && line.startMs !== null) {
        // Use synchronous playback for precise timing
        playAudioAt(line.startMs);
      }
    },
    [lines, playAudioAt]
  );

  const handleLineTextChange = useCallback(
    (lineId: string, newText: string) => {
      updateLineMutation.mutate({ id: lineId, updates: { text: newText } });
    },
    [updateLineMutation]
  );

  const handleLineTimestampChange = useCallback(
    (lineId: string, field: "startMs" | "endMs", value: number | null) => {
      // Use optimistic updates for timestamps (fast local update + debounced save)
      updateLineOptimistically(lineId, { [field]: value });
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

  const handleMarkStart = useCallback(() => {
    if (!activeLineId) return;
    // Read audio time directly for precise timestamp (not from stale state)
    const audio = audioRef.current;
    const preciseTimeMs = audio ? Math.round(audio.currentTime * 1000) : currentTimeMs;
    updateLineOptimistically(activeLineId, { startMs: preciseTimeMs });
  }, [activeLineId, currentTimeMs, updateLineOptimistically]);

  const handleMarkEnd = useCallback(() => {
    if (!activeLineId) return;
    const currentIndex = lines.findIndex((l) => l.id === activeLineId);

    // Read audio time directly for precise timestamp (not from stale state)
    const audio = audioRef.current;
    const preciseTimeMs = audio ? Math.round(audio.currentTime * 1000) : currentTimeMs;
    updateLineOptimistically(activeLineId, { endMs: preciseTimeMs });

    // Set next line's start time (contiguity mode)
    if (currentIndex < lines.length - 1) {
      const nextLine = lines[currentIndex + 1];
      if (nextLine.startMs === null) {
        updateLineOptimistically(nextLine.id, { startMs: preciseTimeMs });
      }
      setActiveLineId(nextLine.id);
    }
  }, [activeLineId, currentTimeMs, lines, updateLineOptimistically]);

  const handleSeek = useCallback(
    (ms: number) => {
      const audio = audioRef.current;
      const maxTime = audioDuration || project?.audioDurationMs || 300000;
      const clampedMs = Math.max(0, Math.min(ms, maxTime));
      setCurrentTimeMs(clampedMs);
      if (audio) {
        audio.currentTime = clampedMs / 1000;
      }
    },
    [project, audioDuration]
  );

  const handleRewind = useCallback(() => {
    const audio = audioRef.current;
    const newTime = Math.max(0, currentTimeMs - 2000);
    setCurrentTimeMs(newTime);
    if (audio) {
      audio.currentTime = newTime / 1000;
    }
  }, [currentTimeMs]);

  const handleTimeUpdate = useCallback((audio: HTMLAudioElement) => {
    const currentMs = Math.round(audio.currentTime * 1000);
    setCurrentTimeMs(currentMs);
    
    // Handle line looping - uses ref to always read latest timestamps (including optimistic updates)
    if (isLooping && isPlaying) {
      const lineData = activeLineDataRef.current;
      if (lineData && lineData.startMs !== null && lineData.endMs !== null) {
        // Check if we've passed the end of the current line
        if (currentMs >= lineData.endMs) {
          audio.currentTime = lineData.startMs / 1000;
        }
      }
    }
  }, [isLooping, isPlaying]);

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
          if (activeLineId) {
            const currentIndex = lines.findIndex((l) => l.id === activeLineId);
            if (currentIndex > 0) {
              handleLineSelect(lines[currentIndex - 1].id);
            }
          }
          break;
        case "ArrowDown":
          e.preventDefault();
          if (activeLineId) {
            const currentIndex = lines.findIndex((l) => l.id === activeLineId);
            if (currentIndex < lines.length - 1) {
              handleLineSelect(lines[currentIndex + 1].id);
            }
          }
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeLineId,
    lines,
    handleRewind,
    handleMarkStart,
    handleMarkEnd,
    handleLineSelect,
  ]);

  const handleExport = useCallback(() => {
    if (!params.projectId) return;
    
    // Trigger download by opening the export URL
    window.open(`/api/projects/${params.projectId}/export/yaml`, "_blank");
    toast.success("YAML manifest exported!");
  }, [params.projectId]);

  const handleExportText = useCallback(() => {
    if (!params.projectId) return;
    
    // Trigger download by opening the export URL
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
      const audioResponse = await fetch(project.audioStorageKey, { credentials: "include" });
      if (!audioResponse.ok) throw new Error("Failed to fetch audio file");
      const arrayBuffer = await audioResponse.arrayBuffer();

      audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const decodedAudio = await audioCtx.decodeAudioData(arrayBuffer);

      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();

      const sampleRate = decodedAudio.sampleRate;
      const numChannels = decodedAudio.numberOfChannels;

      for (let i = 0; i < timedLines.length; i++) {
        const line = timedLines[i];
        const startSample = Math.floor((line.startMs! / 1000) * sampleRate);
        const endSample = Math.min(Math.floor((line.endMs! / 1000) * sampleRate), decodedAudio.length);
        const segmentLength = endSample - startSample;

        if (segmentLength <= 0) continue;

        const segmentBuffer = audioCtx.createBuffer(numChannels, segmentLength, sampleRate);
        for (let ch = 0; ch < numChannels; ch++) {
          const sourceData = decodedAudio.getChannelData(ch);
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
      if (audioCtx) audioCtx.close();
      setIsSlicingAudio(false);
    }
  }, [project, lines]);

  const handleAudioUpload = useCallback(async (file: File) => {
    if (!params.projectId) return;
    
    setIsUploadingAudio(true);
    try {
      // Step 1: Get presigned upload URL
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

      // Step 2: Upload file directly to presigned URL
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

      // Step 3: Get audio duration
      const audioEl = document.createElement("audio");
      audioEl.src = URL.createObjectURL(file);
      await new Promise<void>((resolve) => {
        audioEl.onloadedmetadata = () => resolve();
      });
      const durationMs = Math.round(audioEl.duration * 1000);
      URL.revokeObjectURL(audioEl.src);

      // Step 4: Update project with audio storage key, filename, and duration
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

      // Refresh project data and project list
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
          onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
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
              />
            )}

            {mobileTab === "lines" && (
              <LineEditor
                lines={
                  showNeedsReviewOnly
                    ? lines.filter((l) => l.needsReview)
                    : lines
                }
                sections={sections}
                activeLineId={activeLineId}
                activeSectionId={activeSectionId}
                onLineSelect={handleLineSelect}
                onLinePlay={handleLinePlay}
                onLineTextChange={handleLineTextChange}
                onLineTimestampChange={handleLineTimestampChange}
                onLineDelete={handleLineDelete}
                onLineInsert={handleLineInsert}
                onSectionAddLines={handleSectionAddLines}
              />
            )}

            {mobileTab === "audio" && (
              <div className="h-full p-4 bg-background overflow-auto">
                <AudioControls
                  currentTimeMs={currentTimeMs}
                  durationMs={audioDuration || project.audioDurationMs || 300000}
                  isPlaying={isPlaying}
                  playbackSpeed={playbackSpeed}
                  isLooping={isLooping}
                  onPlayPause={() => setIsPlaying((prev) => !prev)}
                  onSeek={handleSeek}
                  onRewind={handleRewind}
                  onSpeedChange={setPlaybackSpeed}
                  onLoopToggle={() => setIsLooping((prev) => !prev)}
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
                  onClick={() => setIsPlaying((prev) => !prev)}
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
                <div className="flex-1 max-w-xs">
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-100"
                      style={{
                        width: `${
                          (audioDuration || project.audioDurationMs || 300000) > 0
                            ? (currentTimeMs / (audioDuration || project.audioDurationMs || 300000)) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
                <span className="text-xs text-muted-foreground font-mono min-w-[3rem] text-center">
                  {Math.floor(currentTimeMs / 60000)}:{String(Math.floor((currentTimeMs % 60000) / 1000)).padStart(2, "0")}
                </span>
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
              />
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel defaultSize={50} minSize={30}>
              <LineEditor
                lines={
                  showNeedsReviewOnly
                    ? lines.filter((l) => l.needsReview)
                    : lines
                }
                sections={sections}
                activeLineId={activeLineId}
                activeSectionId={activeSectionId}
                onLineSelect={handleLineSelect}
                onLinePlay={handleLinePlay}
                onLineTextChange={handleLineTextChange}
                onLineTimestampChange={handleLineTimestampChange}
                onLineDelete={handleLineDelete}
                onLineInsert={handleLineInsert}
                onSectionAddLines={handleSectionAddLines}
              />
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel defaultSize={30} minSize={25} maxSize={40}>
              <div className="h-full p-4 bg-background overflow-auto scrollbar-thin">
                <AudioControls
                  currentTimeMs={currentTimeMs}
                  durationMs={audioDuration || project.audioDurationMs || 300000}
                  isPlaying={isPlaying}
                  playbackSpeed={playbackSpeed}
                  isLooping={isLooping}
                  onPlayPause={() => setIsPlaying((prev) => !prev)}
                  onSeek={handleSeek}
                  onRewind={handleRewind}
                  onSpeedChange={setPlaybackSpeed}
                  onLoopToggle={() => setIsLooping((prev) => !prev)}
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
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      )}
    </div>
  );
}
