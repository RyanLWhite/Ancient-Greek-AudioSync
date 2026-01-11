import { Section, formatTime } from "@/lib/mockData";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChevronRight, Clock } from "lucide-react";

interface SectionListProps {
  sections: Section[];
  activeSectionId: string | null;
  onSectionClick: (sectionId: string) => void;
}

export function SectionList({
  sections,
  activeSectionId,
  onSectionClick,
}: SectionListProps) {
  return (
    <div className="bg-sidebar border-r border-sidebar-border h-full flex flex-col">
      <div className="p-4 border-b border-sidebar-border">
        <h2 className="text-sm font-semibold text-sidebar-foreground tracking-wide uppercase">
          Sections
        </h2>
      </div>

      <ScrollArea className="flex-1 scrollbar-thin">
        <div className="p-2">
          {sections.map((section, index) => {
            const isActive = section.id === activeSectionId;
            const displayTitle = section.title.replace(/^##\s*/, "");
            const hasTimestamps = section.startMs !== null;

            return (
              <button
                key={section.id}
                data-testid={`section-item-${section.id}`}
                onClick={() => onSectionClick(section.id)}
                className={`w-full text-left p-3 rounded-lg mb-1 transition-all duration-150 group ${
                  isActive
                    ? "bg-sidebar-accent border border-sidebar-primary/30 shadow-sm"
                    : "hover:bg-sidebar-accent/50"
                }`}
              >
                <div className="flex items-start gap-2">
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
                    <p
                      className={`text-sm font-medium truncate ${
                        isActive ? "text-foreground" : "text-sidebar-foreground"
                      }`}
                    >
                      {displayTitle}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      {hasTimestamps ? (
                        <span className="timestamp-badge text-muted-foreground flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5" />
                          {formatTime(section.startMs)} – {formatTime(section.endMs)}
                        </span>
                      ) : (
                        <span className="timestamp-badge text-muted-foreground/50 italic">
                          No timestamps
                        </span>
                      )}
                      <span className="text-[10px] text-muted-foreground">
                        {section.lineIds.length} lines
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-4 w-4 flex-shrink-0 transition-transform ${
                      isActive
                        ? "text-primary rotate-90"
                        : "text-muted-foreground group-hover:translate-x-0.5"
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
