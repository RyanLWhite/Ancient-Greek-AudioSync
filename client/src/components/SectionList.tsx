import { ScrollArea } from "@/components/ui/scroll-area";
import { ChevronRight, Clock } from "lucide-react";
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
  lines?: Array<{ sectionId: string }>;
}

export function SectionList({
  sections,
  activeSectionId,
  onSectionClick,
  onSectionTimestampChange,
  lines = [],
}: SectionListProps) {
  return (
    <div className="bg-sidebar md:border-r border-sidebar-border h-full flex flex-col">
      <div className="p-3 md:p-4 border-b border-sidebar-border">
        <h2 className="text-sm font-semibold text-sidebar-foreground tracking-wide uppercase">
          Sections
        </h2>
      </div>

      <ScrollArea className="flex-1 scrollbar-thin">
        <div className="p-2">
          {sections.map((section, index) => {
            const isActive = section.id === activeSectionId;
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
                <button
                  onClick={() => onSectionClick(section.id)}
                  className="w-full text-left p-3 pb-2"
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
                      <span className="text-[10px] text-muted-foreground">
                        {lines.filter(l => l.sectionId === section.id).length} lines
                      </span>
                    </div>
                    <ChevronRight
                      className={`h-4 w-4 flex-shrink-0 transition-transform ${
                        isActive
                          ? "text-primary rotate-90"
                          : "text-muted-foreground"
                      }`}
                    />
                  </div>
                </button>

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
    </div>
  );
}
