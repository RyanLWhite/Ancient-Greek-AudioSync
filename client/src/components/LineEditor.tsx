import { useState, useMemo, memo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TimestampInput } from "./TimestampInput";
import {
  Play,
  AlertTriangle,
  Clock,
  Pencil,
  Check,
  X,
  Plus,
  Trash2,
  Scissors,
  ChevronDown,
  ChevronRight,
  Download,
} from "lucide-react";

interface Line {
  id: string;
  sectionId: string;
  subsectionId: string | null;
  text: string;
  startMs: number | null;
  endMs: number | null;
  position: number;
  needsReview: boolean;
}

interface Section {
  id: string;
  title: string;
}

interface Subsection {
  id: string;
  sectionId: string;
  title: string;
  startMs: number | null;
  endMs: number | null;
  position: number;
}

interface LineEditorProps {
  lines: Line[];
  sections: Section[];
  subsections: Subsection[];
  activeLineId: string | null;
  activeSectionId: string | null;
  onLineSelect: (lineId: string) => void;
  onLinePlay: (lineId: string) => void;
  onLineTextChange: (lineId: string, newText: string) => void;
  onLineTimestampChange: (lineId: string, field: "startMs" | "endMs", value: number | null) => void;
  onLineDelete: (lineId: string) => void;
  onLineInsert: (afterLineId: string) => void;
  onSectionAddLines: (sectionId: string, texts: string[]) => void;
  onCreateSubsection?: (sectionId: string, startLineId: string, endLinePosition: number, title: string) => void;
  onSubsectionRename?: (subsectionId: string, newTitle: string) => void;
  onSubsectionDelete?: (subsectionId: string) => void;
  onSubsectionTimestampChange?: (subsectionId: string, field: "startMs" | "endMs", value: number | null) => void;
  onLineReviewClear: (lineId: string) => void;
  onSubsectionExportAudio?: (subsectionId: string) => void;
}

export const LineEditor = memo(function LineEditor({
  lines,
  sections,
  subsections,
  activeLineId,
  activeSectionId,
  onLineSelect,
  onLinePlay,
  onLineTextChange,
  onLineTimestampChange,
  onLineDelete,
  onLineInsert,
  onSectionAddLines,
  onCreateSubsection,
  onSubsectionRename,
  onLineReviewClear,
  onSubsectionDelete,
  onSubsectionTimestampChange,
  onSubsectionExportAudio,
}: LineEditorProps) {
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [showAddLinesDialog, setShowAddLinesDialog] = useState(false);
  const [addLinesText, setAddLinesText] = useState("");
  const [showSubsectionDialog, setShowSubsectionDialog] = useState<string | null>(null);
  const [subsectionTitle, setSubsectionTitle] = useState("");
  const [subsectionEndLine, setSubsectionEndLine] = useState("");
  const [collapsedSubsections, setCollapsedSubsections] = useState<Set<string>>(new Set());
  const [editingSubsectionId, setEditingSubsectionId] = useState<string | null>(null);
  const [editSubsectionTitle, setEditSubsectionTitle] = useState("");

  const startEditing = (line: Line) => {
    setEditingLineId(line.id);
    setEditText(line.text);
  };

  const saveEdit = () => {
    if (editingLineId) {
      onLineTextChange(editingLineId, editText);
      setEditingLineId(null);
    }
  };

  const cancelEdit = () => {
    setEditingLineId(null);
    setEditText("");
  };

  const handleAddLinesSubmit = () => {
    if (!activeSectionId) return;
    
    const texts = addLinesText.split('\n').filter((t) => t.trim().length > 0);
    if (texts.length === 0) return;
    
    onSectionAddLines(activeSectionId, texts);
    setShowAddLinesDialog(false);
    setAddLinesText("");
  };

  const handleAddLinesCancel = () => {
    setShowAddLinesDialog(false);
    setAddLinesText("");
  };

  const handleCreateSubsectionSubmit = () => {
    if (!activeSectionId || !showSubsectionDialog || !onCreateSubsection) return;
    if (!subsectionTitle.trim()) return;
    const endPos = parseInt(subsectionEndLine, 10);
    if (isNaN(endPos) || endPos <= 0) return;
    onCreateSubsection(activeSectionId, showSubsectionDialog, endPos, subsectionTitle.trim());
    setShowSubsectionDialog(null);
    setSubsectionTitle("");
    setSubsectionEndLine("");
  };

  const toggleSubsection = (subsectionId: string) => {
    setCollapsedSubsections((prev) => {
      const next = new Set(prev);
      if (next.has(subsectionId)) {
        next.delete(subsectionId);
      } else {
        next.add(subsectionId);
      }
      return next;
    });
  };

  const filteredLines = activeSectionId
    ? lines.filter((l) => l.sectionId === activeSectionId)
    : lines;

  const activeSection = sections.find((s) => s.id === activeSectionId);
  const sectionSubsections = activeSectionId
    ? subsections.filter((s) => s.sectionId === activeSectionId).sort((a, b) => a.position - b.position)
    : [];

  const hasSubsections = sectionSubsections.length > 0;

  const groupedContent = useMemo(() => {
    if (!hasSubsections) {
      return [{ type: "lines" as const, lines: filteredLines }];
    }

    const subMap = new Map<string, Subsection>();
    for (const sub of sectionSubsections) {
      subMap.set(sub.id, sub);
    }

    const groups: Array<
      | { type: "unassigned"; lines: Line[] }
      | { type: "subsection"; subsection: Subsection; lines: Line[] }
    > = [];

    let currentSubId: string | null = null;
    let currentLines: Line[] = [];

    const flushGroup = () => {
      if (currentLines.length === 0) return;
      if (currentSubId && subMap.has(currentSubId)) {
        groups.push({ type: "subsection", subsection: subMap.get(currentSubId)!, lines: currentLines });
      } else {
        groups.push({ type: "unassigned", lines: currentLines });
      }
      currentLines = [];
    };

    for (const line of filteredLines) {
      const lineSubId = line.subsectionId || null;
      if (lineSubId !== currentSubId) {
        flushGroup();
        currentSubId = lineSubId;
      }
      currentLines.push(line);
    }
    flushGroup();

    return groups;
  }, [filteredLines, hasSubsections, sectionSubsections]);

  const renderLine = (line: Line) => {
    const isActive = line.id === activeLineId;
    const isEditing = line.id === editingLineId;
    const hasTimestamps = line.startMs !== null && line.endMs !== null;

    return (
      <div
        key={line.id}
        data-testid={`line-item-${line.id}`}
        onClick={() => !isEditing && onLineSelect(line.id)}
        className={`group rounded-lg p-3 cursor-pointer transition-all duration-150 ${
          isActive
            ? "line-highlight"
            : line.needsReview
            ? "line-needs-review"
            : "hover:bg-secondary/50"
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 flex flex-col items-center gap-1 pt-0.5">
            <span className="text-[10px] font-mono text-muted-foreground w-6 text-right">
              {line.position}
            </span>
            {line.needsReview && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    data-testid={`button-clear-review-${line.id}`}
                    className="relative z-10 p-0.5 rounded hover:bg-destructive/10 transition-colors"
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onLineReviewClear(line.id);
                    }}
                  >
                    <AlertTriangle className="h-3 w-3 text-destructive/70" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Click to clear review flag</TooltipContent>
              </Tooltip>
            )}
          </div>

          <div className="flex-1 min-w-0">
            {isEditing ? (
              <div className="flex flex-col gap-2">
                <textarea
                  data-testid={`input-line-text-${line.id}`}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="w-full p-2 font-greek text-lg leading-relaxed bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                  rows={2}
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button
                    data-testid={`button-save-${line.id}`}
                    size="sm"
                    onClick={saveEdit}
                    className="gap-1"
                  >
                    <Check className="h-3 w-3" /> Save
                  </Button>
                  <Button
                    data-testid={`button-cancel-${line.id}`}
                    size="sm"
                    variant="ghost"
                    onClick={cancelEdit}
                    className="gap-1"
                  >
                    <X className="h-3 w-3" /> Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="font-greek text-base md:text-lg leading-relaxed text-foreground">
                {line.text}
              </p>
            )}

            {!isEditing && (
              <div
                className="flex items-center gap-2 mt-2"
                onClick={(e) => e.stopPropagation()}
              >
                <TimestampInput
                  data-testid={`input-line-start-${line.id}`}
                  valueMs={line.startMs}
                  onChange={(value) => onLineTimestampChange(line.id, "startMs", value)}
                />
                <span className="text-muted-foreground text-xs">→</span>
                <TimestampInput
                  data-testid={`input-line-end-${line.id}`}
                  valueMs={line.endMs}
                  onChange={(value) => onLineTimestampChange(line.id, "endMs", value)}
                />
              </div>
            )}
          </div>

          {!isEditing && (
            <div className={`flex-shrink-0 flex items-center gap-1 transition-opacity ${isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    data-testid={`button-play-line-${line.id}`}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLinePlay(line.id);
                    }}
                    disabled={!hasTimestamps}
                  >
                    <Play className="h-3 w-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Play line</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    data-testid={`button-edit-line-${line.id}`}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={(e) => {
                      e.stopPropagation();
                      startEditing(line);
                    }}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Edit text</TooltipContent>
              </Tooltip>

              {onCreateSubsection && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      data-testid={`button-create-subsection-${line.id}`}
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowSubsectionDialog(line.id);
                        setSubsectionTitle("");
                        setSubsectionEndLine(String(line.position));
                      }}
                    >
                      <Scissors className="h-3 w-3" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Create subsection starting here</TooltipContent>
                </Tooltip>
              )}

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    data-testid={`button-insert-line-${line.id}`}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLineInsert(line.id);
                    }}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Insert line below</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    data-testid={`button-delete-line-${line.id}`}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 hover:text-destructive"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLineDelete(line.id);
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Delete line</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-card">
      {activeSection && (
        <div className="p-3 md:p-4 border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-10">
          <h3 className="font-serif text-base md:text-lg font-semibold text-foreground">
            {activeSection.title.replace(/^##\s*/, "")}
          </h3>
          <div className="flex flex-wrap items-center gap-2 md:gap-3 mt-1 text-xs md:text-sm text-muted-foreground">
            <span className="timestamp-badge flex items-center gap-1 hidden sm:flex">
              <Clock className="h-3 w-3" />
              Click timestamps to edit
            </span>
            <span>{filteredLines.length} lines</span>
            <span className="text-destructive/70">
              {filteredLines.filter((l) => l.needsReview).length} need review
            </span>
            {hasSubsections && (
              <span>{sectionSubsections.length} subsections</span>
            )}
          </div>
        </div>
      )}

      <ScrollArea className="flex-1 scrollbar-thin">
        <div className="p-2 md:p-4 space-y-1">
          {hasSubsections ? (
            groupedContent.map((group, groupIndex) => {
              if (group.type === "unassigned") {
                return (
                  <div key="unassigned" className="mb-4">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide px-3 py-2">
                      Unassigned Lines
                    </div>
                    {group.lines.map(renderLine)}
                  </div>
                );
              }

              if (group.type === "subsection") {
                const sub = group.subsection;
                const isCollapsed = collapsedSubsections.has(sub.id);
                const isEditingSub = editingSubsectionId === sub.id;

                return (
                  <div key={sub.id} className="mb-4 border border-border/50 rounded-lg overflow-hidden">
                    <div
                      className="flex items-center gap-2 px-3 py-2 bg-muted/30 border-b border-border/30 cursor-pointer"
                      onClick={() => toggleSubsection(sub.id)}
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                      )}
                      {isEditingSub ? (
                        <div className="flex items-center gap-1 flex-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            data-testid={`input-subsection-title-${sub.id}`}
                            type="text"
                            value={editSubsectionTitle}
                            onChange={(e) => setEditSubsectionTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                onSubsectionRename?.(sub.id, editSubsectionTitle.trim());
                                setEditingSubsectionId(null);
                              }
                              if (e.key === "Escape") setEditingSubsectionId(null);
                            }}
                            className="flex-1 text-sm font-medium bg-background border border-input rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-ring"
                            autoFocus
                          />
                          <Button size="icon" variant="ghost" className="h-5 w-5" onClick={() => {
                            onSubsectionRename?.(sub.id, editSubsectionTitle.trim());
                            setEditingSubsectionId(null);
                          }}>
                            <Check className="h-3 w-3" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-5 w-5" onClick={() => setEditingSubsectionId(null)}>
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-sm font-medium text-foreground flex-1">{sub.title}</span>
                      )}
                      <span className="text-[10px] text-muted-foreground">{group.lines.length} lines</span>
                      {!isEditingSub && (
                        <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                          {onSubsectionTimestampChange && (
                            <div className="flex items-center gap-1 text-[10px] text-muted-foreground mr-1">
                              <TimestampInput
                                data-testid={`input-subsection-start-${sub.id}`}
                                valueMs={sub.startMs}
                                onChange={(value) => onSubsectionTimestampChange(sub.id, "startMs", value)}
                              />
                              <span>–</span>
                              <TimestampInput
                                data-testid={`input-subsection-end-${sub.id}`}
                                valueMs={sub.endMs}
                                onChange={(value) => onSubsectionTimestampChange(sub.id, "endMs", value)}
                              />
                            </div>
                          )}
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                data-testid={`button-edit-subsection-${sub.id}`}
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                onClick={() => {
                                  setEditingSubsectionId(sub.id);
                                  setEditSubsectionTitle(sub.title);
                                }}
                              >
                                <Pencil className="h-3 w-3" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Rename subsection</TooltipContent>
                          </Tooltip>
                          {onSubsectionExportAudio && sub.startMs !== null && sub.endMs !== null && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  data-testid={`button-export-audio-subsection-${sub.id}`}
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6"
                                  onClick={() => onSubsectionExportAudio(sub.id)}
                                >
                                  <Download className="h-3 w-3" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Export audio</TooltipContent>
                            </Tooltip>
                          )}
                          {onSubsectionDelete && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  data-testid={`button-delete-subsection-${sub.id}`}
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6 hover:text-destructive"
                                  onClick={() => onSubsectionDelete(sub.id)}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Delete subsection (keeps lines)</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      )}
                    </div>
                    {!isCollapsed && (
                      <div className="space-y-1 p-1">
                        {group.lines.map(renderLine)}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div key={groupIndex} className="space-y-1">
                  {(group as any).lines?.map(renderLine)}
                </div>
              );
            })
          ) : (
            filteredLines.map(renderLine)
          )}

          <button
            data-testid="button-add-line"
            className="w-full p-3 rounded-lg border border-dashed border-border hover:border-primary/50 hover:bg-primary/5 transition-colors flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={!activeSectionId}
            onClick={() => setShowAddLinesDialog(true)}
          >
            <Plus className="h-4 w-4" />
            Add new lines
          </button>
        </div>
      </ScrollArea>

      <Dialog open={showAddLinesDialog} onOpenChange={setShowAddLinesDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add New Lines</DialogTitle>
            <DialogDescription>
              Paste or type text below. Each line will become a separate line entry.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <textarea
              data-testid="input-add-lines-text"
              value={addLinesText}
              onChange={(e) => setAddLinesText(e.target.value)}
              placeholder="Paste multiple lines of text here...&#10;Each line will become a separate entry."
              className="w-full h-48 p-3 font-greek text-base leading-relaxed bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring resize-none"
              autoFocus
            />
            <p className="text-xs text-muted-foreground mt-2">
              {addLinesText.split('\n').filter((t) => t.trim().length > 0).length} lines will be added
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={handleAddLinesCancel}>
              Cancel
            </Button>
            <Button 
              onClick={handleAddLinesSubmit}
              disabled={addLinesText.split('\n').filter((t) => t.trim().length > 0).length === 0}
            >
              Add Lines
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showSubsectionDialog !== null} onOpenChange={() => setShowSubsectionDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Subsection</DialogTitle>
            <DialogDescription>
              {(() => {
                const startLine = filteredLines.find((l) => l.id === showSubsectionDialog);
                return startLine
                  ? `Starting from line ${startLine.position}. Enter the end line number and a name for this subsection.`
                  : "Enter the end line number and a name for this subsection.";
              })()}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-sm font-medium text-foreground">Subsection Name</label>
              <input
                data-testid="input-subsection-name"
                type="text"
                value={subsectionTitle}
                onChange={(e) => setSubsectionTitle(e.target.value)}
                placeholder="e.g., Invocation to the Muse"
                className="w-full mt-1 p-2 bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                autoFocus
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground">End Line Number</label>
              <input
                data-testid="input-subsection-end-line"
                type="number"
                value={subsectionEndLine}
                onChange={(e) => setSubsectionEndLine(e.target.value)}
                min={(() => {
                  const startLine = filteredLines.find((l) => l.id === showSubsectionDialog);
                  return startLine ? startLine.position : 1;
                })()}
                max={filteredLines.length > 0 ? filteredLines[filteredLines.length - 1].position : undefined}
                className="w-full mt-1 p-2 bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <p className="text-xs text-muted-foreground mt-1">
                {(() => {
                  const startLine = filteredLines.find((l) => l.id === showSubsectionDialog);
                  const endPos = parseInt(subsectionEndLine, 10);
                  if (startLine && !isNaN(endPos) && endPos >= startLine.position) {
                    return `${endPos - startLine.position + 1} lines will be included (lines ${startLine.position}\u2013${endPos})`;
                  }
                  return "Enter a valid line number";
                })()}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowSubsectionDialog(null)}>Cancel</Button>
            <Button
              data-testid="button-confirm-create-subsection"
              onClick={handleCreateSubsectionSubmit}
              disabled={!subsectionTitle.trim() || !subsectionEndLine || parseInt(subsectionEndLine, 10) <= 0}
            >
              Create Subsection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});
