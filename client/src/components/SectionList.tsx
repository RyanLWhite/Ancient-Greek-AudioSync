import { useState, memo } from "react";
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
import { ChevronRight, Clock, Plus, Pencil, Trash2, Check, X, Download } from "lucide-react";
import { TimestampInput } from "./TimestampInput";

interface Section {
  id: string;
  title: string;
  startMs: number | null;
  endMs: number | null;
  position: number;
}

interface SectionListProps {
  sections: Section[];
  activeSectionId: string | null;
  onSectionClick: (sectionId: string) => void;
  onSectionTimestampChange: (sectionId: string, field: "startMs" | "endMs", value: number | null) => void;
  onSectionAdd: (title: string, texts?: string[]) => void;
  onSectionRename: (sectionId: string, newTitle: string) => void;
  onSectionDelete: (sectionId: string) => void;
  onSectionExportAudio?: (sectionId: string) => void;
  lines?: Array<{ sectionId: string }>;
}

export const SectionList = memo(function SectionList({
  sections,
  activeSectionId,
  onSectionClick,
  onSectionTimestampChange,
  onSectionAdd,
  onSectionRename,
  onSectionDelete,
  onSectionExportAudio,
  lines = [],
}: SectionListProps) {
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionText, setNewSectionText] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

  const startEditing = (section: Section) => {
    setEditingSectionId(section.id);
    setEditTitle(section.title.replace(/^##\s*/, ""));
  };

  const saveEdit = () => {
    if (editingSectionId && editTitle.trim()) {
      onSectionRename(editingSectionId, editTitle.trim());
      setEditingSectionId(null);
    }
  };

  const cancelEdit = () => {
    setEditingSectionId(null);
    setEditTitle("");
  };

  const handleAddSubmit = () => {
    if (!newSectionTitle.trim()) return;
    const texts = newSectionText
      .split("\n")
      .filter((t) => t.trim().length > 0);
    onSectionAdd(newSectionTitle.trim(), texts.length > 0 ? texts : undefined);
    setShowAddDialog(false);
    setNewSectionTitle("");
    setNewSectionText("");
  };

  const handleDelete = (sectionId: string) => {
    onSectionDelete(sectionId);
    setShowDeleteConfirm(null);
  };

  return (
    <div className="bg-sidebar md:border-r border-sidebar-border h-full flex flex-col">
      <div className="p-3 md:p-4 border-b border-sidebar-border flex items-center justify-between">
        <h2 className="text-sm font-semibold text-sidebar-foreground tracking-wide uppercase">
          Sections
        </h2>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              data-testid="button-add-section"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setShowAddDialog(true)}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add section</TooltipContent>
        </Tooltip>
      </div>

      <ScrollArea className="flex-1 scrollbar-thin">
        <div className="p-2">
          {sections.map((section, index) => {
            const isActive = section.id === activeSectionId;
            const isEditing = section.id === editingSectionId;
            const displayTitle = section.title.replace(/^##\s*/, "");

            return (
              <div
                key={section.id}
                data-testid={`section-item-${section.id}`}
                className={`rounded-lg mb-1 transition-all duration-150 ${
                  isActive
                    ? "bg-sidebar-accent border border-sidebar-primary/30 shadow-sm"
                    : "hover:bg-sidebar-accent/50"
                }`}
              >
                <div className="flex items-start gap-2 p-3 pb-2">
                  <button
                    onClick={() => onSectionClick(section.id)}
                    className="flex items-start gap-2 flex-1 min-w-0 text-left"
                  >
                    <span
                      className={`flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold ${
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {index + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            data-testid={`input-section-title-${section.id}`}
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveEdit();
                              if (e.key === "Escape") cancelEdit();
                            }}
                            className="w-full text-sm font-medium bg-background border border-input rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-ring"
                            autoFocus
                          />
                          <Button size="icon" variant="ghost" className="h-5 w-5" onClick={saveEdit}>
                            <Check className="h-3 w-3" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-5 w-5" onClick={cancelEdit}>
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : (
                        <>
                          <p
                            className={`text-sm font-medium truncate ${
                              isActive ? "text-foreground" : "text-sidebar-foreground"
                            }`}
                          >
                            {displayTitle}
                          </p>
                          <span className="text-[10px] text-muted-foreground">
                            {lines.filter((l) => l.sectionId === section.id).length} lines
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  {!isEditing && (
                    <div className={`flex-shrink-0 flex items-center gap-0.5 transition-opacity ${
                      isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                    }`} style={{ opacity: isActive ? 1 : undefined }}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            data-testid={`button-edit-section-${section.id}`}
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditing(section);
                            }}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Rename section</TooltipContent>
                      </Tooltip>
                      {onSectionExportAudio && section.startMs !== null && section.endMs !== null && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              data-testid={`button-export-audio-section-${section.id}`}
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSectionExportAudio(section.id);
                              }}
                            >
                              <Download className="h-3 w-3" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Export audio</TooltipContent>
                        </Tooltip>
                      )}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            data-testid={`button-delete-section-${section.id}`}
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 hover:text-destructive"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowDeleteConfirm(section.id);
                            }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete section</TooltipContent>
                      </Tooltip>
                    </div>
                  )}

                  <ChevronRight
                    className={`h-4 w-4 flex-shrink-0 transition-transform ${
                      isActive
                        ? "text-primary rotate-90"
                        : "text-muted-foreground"
                    }`}
                  />
                </div>

                <div className="px-3 pb-3 pt-1">
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Clock className="h-2.5 w-2.5" />
                    <TimestampInput
                      data-testid={`input-section-start-${section.id}`}
                      valueMs={section.startMs}
                      onChange={(value) => onSectionTimestampChange(section.id, "startMs", value)}
                    />
                    <span>–</span>
                    <TimestampInput
                      data-testid={`input-section-end-${section.id}`}
                      valueMs={section.endMs}
                      onChange={(value) => onSectionTimestampChange(section.id, "endMs", value)}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </ScrollArea>

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add New Section</DialogTitle>
            <DialogDescription>
              Create a new section. Optionally paste text below — each line becomes a separate line entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-sm font-medium text-foreground">Section Title</label>
              <input
                data-testid="input-new-section-title"
                type="text"
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="e.g., Book 1, Lines 1-50"
                className="w-full mt-1 p-2 bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                autoFocus
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground">Text Content (optional)</label>
              <textarea
                data-testid="input-new-section-text"
                value={newSectionText}
                onChange={(e) => setNewSectionText(e.target.value)}
                placeholder="Paste text here...&#10;Each line becomes a separate line entry.&#10;You can paste hundreds of lines at once."
                className="w-full mt-1 h-48 p-3 font-greek text-base leading-relaxed bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring resize-none"
              />
              <p className="text-xs text-muted-foreground mt-1">
                {newSectionText.split("\n").filter((t) => t.trim().length > 0).length} lines will be added
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setShowAddDialog(false); setNewSectionTitle(""); setNewSectionText(""); }}>
              Cancel
            </Button>
            <Button
              data-testid="button-confirm-add-section"
              onClick={handleAddSubmit}
              disabled={!newSectionTitle.trim()}
            >
              Add Section
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showDeleteConfirm !== null} onOpenChange={() => setShowDeleteConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Section</DialogTitle>
            <DialogDescription>
              This will permanently delete this section and all its lines. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowDeleteConfirm(null)}>Cancel</Button>
            <Button
              data-testid="button-confirm-delete-section"
              variant="destructive"
              onClick={() => showDeleteConfirm && handleDelete(showDeleteConfirm)}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});
