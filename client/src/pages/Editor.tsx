import { useState, useEffect, useCallback } from "react";
import { useParams } from "wouter";
import {
  mockProject,
  mockSections,
  mockLines,
  Line,
  Section,
} from "@/lib/mockData";
import { ProjectHeader } from "@/components/ProjectHeader";
import { SectionList } from "@/components/SectionList";
import { LineEditor } from "@/components/LineEditor";
import { AudioControls } from "@/components/AudioControls";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";

export default function Editor() {
  const params = useParams<{ projectId: string }>();
  const [sections, setSections] = useState<Section[]>(mockSections);
  const [lines, setLines] = useState<Line[]>(mockLines);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(
    mockSections[0]?.id || null
  );
  const [activeLineId, setActiveLineId] = useState<string | null>(
    mockLines[0]?.id || null
  );
  const [showNeedsReviewOnly, setShowNeedsReviewOnly] = useState(false);

  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [isLooping, setIsLooping] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    if (isPlaying) {
      interval = setInterval(() => {
        setCurrentTimeMs((prev) => {
          const newTime = prev + 100 * playbackSpeed;
          if (newTime >= mockProject.audioDurationMs) {
            setIsPlaying(false);
            return mockProject.audioDurationMs;
          }
          return newTime;
        });
      }, 100);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isPlaying, playbackSpeed]);

  const handleSectionClick = useCallback((sectionId: string) => {
    setActiveSectionId(sectionId);
    const section = sections.find((s) => s.id === sectionId);
    if (section && section.startMs !== null) {
      setCurrentTimeMs(section.startMs);
    }
    const firstLineId = section?.lineIds[0];
    if (firstLineId) {
      setActiveLineId(firstLineId);
    }
  }, [sections]);

  const handleLineSelect = useCallback((lineId: string) => {
    setActiveLineId(lineId);
    const line = lines.find((l) => l.id === lineId);
    if (line && line.startMs !== null) {
      setCurrentTimeMs(line.startMs);
    }
  }, [lines]);

  const handleLinePlay = useCallback((lineId: string) => {
    const line = lines.find((l) => l.id === lineId);
    if (line && line.startMs !== null) {
      setCurrentTimeMs(line.startMs);
      setIsPlaying(true);
    }
  }, [lines]);

  const handleLineTextChange = useCallback((lineId: string, newText: string) => {
    setLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, text: newText } : l))
    );
    setHasUnsavedChanges(true);
  }, []);

  const handleLineTimestampChange = useCallback(
    (lineId: string, field: "startMs" | "endMs", value: number | null) => {
      setLines((prev) =>
        prev.map((l) => (l.id === lineId ? { ...l, [field]: value } : l))
      );
      setHasUnsavedChanges(true);
    },
    []
  );

  const handleLineDelete = useCallback((lineId: string) => {
    setLines((prev) => {
      const filtered = prev.filter((l) => l.id !== lineId);
      return filtered.map((l, i) => ({ ...l, position: i + 1 }));
    });
    if (activeLineId === lineId) {
      const currentIndex = lines.findIndex((l) => l.id === lineId);
      const nextLine = lines[currentIndex + 1] || lines[currentIndex - 1];
      setActiveLineId(nextLine?.id || null);
    }
    setHasUnsavedChanges(true);
  }, [activeLineId, lines]);

  const handleSectionTimestampChange = useCallback(
    (sectionId: string, field: "startMs" | "endMs", value: number | null) => {
      setSections((prev) =>
        prev.map((s) => (s.id === sectionId ? { ...s, [field]: value } : s))
      );
      setHasUnsavedChanges(true);
    },
    []
  );

  const handleMarkStart = useCallback(() => {
    if (!activeLineId) return;
    setLines((prev) =>
      prev.map((l) =>
        l.id === activeLineId ? { ...l, startMs: currentTimeMs } : l
      )
    );
    setHasUnsavedChanges(true);
  }, [activeLineId, currentTimeMs]);

  const handleMarkEnd = useCallback(() => {
    if (!activeLineId) return;
    const currentIndex = lines.findIndex((l) => l.id === activeLineId);

    setLines((prev) => {
      const updated = prev.map((l, i) => {
        if (l.id === activeLineId) {
          return { ...l, endMs: currentTimeMs };
        }
        if (i === currentIndex + 1 && l.startMs === null) {
          return { ...l, startMs: currentTimeMs };
        }
        return l;
      });
      return updated;
    });

    if (currentIndex < lines.length - 1) {
      setActiveLineId(lines[currentIndex + 1].id);
    }

    setHasUnsavedChanges(true);
  }, [activeLineId, currentTimeMs, lines]);

  const handleSeek = useCallback((ms: number) => {
    setCurrentTimeMs(Math.max(0, Math.min(ms, mockProject.audioDurationMs)));
  }, []);

  const handleRewind = useCallback(() => {
    setCurrentTimeMs((prev) => Math.max(0, prev - 2000));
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
  }, [activeLineId, lines, handleRewind, handleMarkStart, handleMarkEnd, handleLineSelect]);

  const handleExport = useCallback(() => {
    console.log("Exporting YAML manifest...");
  }, []);

  return (
    <div className="h-screen flex flex-col bg-background grain">
      <ProjectHeader
        project={mockProject}
        hasUnsavedChanges={hasUnsavedChanges}
        showNeedsReviewOnly={showNeedsReviewOnly}
        onToggleFilter={() => setShowNeedsReviewOnly((prev) => !prev)}
        onExport={handleExport}
      />

      <div className="flex-1 overflow-hidden">
        <ResizablePanelGroup direction="horizontal">
          <ResizablePanel defaultSize={20} minSize={15} maxSize={30}>
            <SectionList
              sections={sections}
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
            />
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel defaultSize={30} minSize={25} maxSize={40}>
            <div className="h-full p-4 bg-background overflow-auto scrollbar-thin">
              <AudioControls
                currentTimeMs={currentTimeMs}
                durationMs={mockProject.audioDurationMs}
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
                      <span>Line {lines.find((l) => l.id === activeLineId)?.position}</span>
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
