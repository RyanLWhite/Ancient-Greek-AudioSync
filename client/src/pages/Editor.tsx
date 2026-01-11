import { useState, useEffect, useCallback, useRef } from "react";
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

export default function Editor() {
  const params = useParams<{ projectId: string }>();
  const [, navigate] = useLocation();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [showNeedsReviewOnly, setShowNeedsReviewOnly] = useState(false);

  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [isLooping, setIsLooping] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [audioDuration, setAudioDuration] = useState(0);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<number | null>(null);


  // Sync isPlaying state with audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      console.log("Audio ref not available");
      return;
    }

    if (isPlaying) {
      // Capture the pending seek time before clearing it
      const seekTimeMs = pendingSeekRef.current;
      pendingSeekRef.current = null;
      
      // Check if audio is ready to play
      if (audio.readyState >= 2) {
        // Apply pending seek before playing
        if (seekTimeMs !== null) {
          console.log("Seeking to:", seekTimeMs / 1000, "seconds");
          audio.currentTime = seekTimeMs / 1000;
        }
        audio.play().catch((err) => {
          console.error("Error playing audio:", err);
          toast.error("Could not play audio");
          setIsPlaying(false);
        });
      } else {
        // Wait for enough data to play
        const handleCanPlay = () => {
          // Apply seek time when audio is ready
          if (seekTimeMs !== null) {
            console.log("Seeking after canplay to:", seekTimeMs / 1000, "seconds");
            audio.currentTime = seekTimeMs / 1000;
          }
          audio.play().catch((err) => {
            console.error("Error playing audio after canplay:", err);
            toast.error("Could not play audio");
            setIsPlaying(false);
          });
          audio.removeEventListener("canplay", handleCanPlay);
        };
        audio.addEventListener("canplay", handleCanPlay);
        return () => audio.removeEventListener("canplay", handleCanPlay);
      }
    } else {
      audio.pause();
    }
  }, [isPlaying]);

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

  const { data: lines = [], isLoading: linesLoading } = useQuery<Line[]>({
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

  useEffect(() => {
    if (sections.length > 0 && !activeSectionId) {
      setActiveSectionId(sections[0].id);
    }
  }, [sections, activeSectionId]);

  useEffect(() => {
    if (lines.length > 0 && !activeLineId) {
      setActiveLineId(lines[0].id);
    }
  }, [lines, activeLineId]);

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
      const line = lines.find((l) => l.id === lineId);
      if (line && line.startMs !== null) {
        const audio = audioRef.current;
        setCurrentTimeMs(line.startMs);
        pendingSeekRef.current = line.startMs;
        if (audio) {
          audio.currentTime = line.startMs / 1000;
        }
        setIsPlaying(true);
      }
    },
    [lines]
  );

  const handleLineTextChange = useCallback(
    (lineId: string, newText: string) => {
      updateLineMutation.mutate({ id: lineId, updates: { text: newText } });
    },
    [updateLineMutation]
  );

  const handleLineTimestampChange = useCallback(
    (lineId: string, field: "startMs" | "endMs", value: number | null) => {
      updateLineMutation.mutate({ id: lineId, updates: { [field]: value } });
    },
    [updateLineMutation]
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
    updateLineMutation.mutate({
      id: activeLineId,
      updates: { startMs: currentTimeMs },
    });
  }, [activeLineId, currentTimeMs, updateLineMutation]);

  const handleMarkEnd = useCallback(() => {
    if (!activeLineId) return;
    const currentIndex = lines.findIndex((l) => l.id === activeLineId);

    updateLineMutation.mutate({
      id: activeLineId,
      updates: { endMs: currentTimeMs },
    });

    if (currentIndex < lines.length - 1) {
      const nextLine = lines[currentIndex + 1];
      if (nextLine.startMs === null) {
        updateLineMutation.mutate({
          id: nextLine.id,
          updates: { startMs: currentTimeMs },
        });
      }
      setActiveLineId(nextLine.id);
    }
  }, [activeLineId, currentTimeMs, lines, updateLineMutation]);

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
    const currentMs = Math.floor(audio.currentTime * 1000);
    setCurrentTimeMs(currentMs);
    
    // Handle line looping
    if (isLooping && activeLineId && isPlaying) {
      const activeLine = lines.find((l) => l.id === activeLineId);
      if (activeLine && activeLine.startMs !== null && activeLine.endMs !== null) {
        // Check if we've passed the end of the current line
        if (currentMs >= activeLine.endMs) {
          audio.currentTime = activeLine.startMs / 1000;
        }
      }
    }
  }, [isLooping, activeLineId, lines, isPlaying]);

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
        onToggleFilter={() => setShowNeedsReviewOnly((prev) => !prev)}
        onExport={handleExport}
        onExportText={handleExportText}
        onAudioUpload={handleAudioUpload}
      />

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
    </div>
  );
}
