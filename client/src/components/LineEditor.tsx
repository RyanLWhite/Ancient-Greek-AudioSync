import { useState } from "react";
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
} from "lucide-react";

interface Line {
  id: string;
  sectionId: string;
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

interface LineEditorProps {
  lines: Line[];
  sections: Section[];
  activeLineId: string | null;
  activeSectionId: string | null;
  onLineSelect: (lineId: string) => void;
  onLinePlay: (lineId: string) => void;
  onLineTextChange: (lineId: string, newText: string) => void;
  onLineTimestampChange: (lineId: string, field: "startMs" | "endMs", value: number | null) => void;
  onLineDelete: (lineId: string) => void;
  onLineInsert: (afterLineId: string) => void;
  onSectionAddLines: (sectionId: string, texts: string[]) => void;
}

export function LineEditor({
  lines,
  sections,
  activeLineId,
  activeSectionId,
  onLineSelect,
  onLinePlay,
  onLineTextChange,
  onLineTimestampChange,
  onLineDelete,
  onLineInsert,
  onSectionAddLines,
}: LineEditorProps) {
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [showAddLinesDialog, setShowAddLinesDialog] = useState(false);
  const [addLinesText, setAddLinesText] = useState("");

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

  const filteredLines = activeSectionId
    ? lines.filter((l) => l.sectionId === activeSectionId)
    : lines;

  const activeSection = sections.find((s) => s.id === activeSectionId);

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
          </div>
        </div>
      )}

      <ScrollArea className="flex-1 scrollbar-thin">
        <div className="p-2 md:p-4 space-y-1">
          {filteredLines.map((line) => {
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
                        <TooltipTrigger>
                          <AlertTriangle className="h-3 w-3 text-destructive/70" />
                        </TooltipTrigger>
                        <TooltipContent>Needs review</TooltipContent>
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
          })}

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
    </div>
  );
}
