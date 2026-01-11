import { useState } from "react";
import { Link } from "wouter";
import { mockProjects, Project, formatDuration } from "@/lib/mockData";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Plus,
  Scroll,
  Music,
  Clock,
  Calendar,
  ArrowRight,
  Upload,
  FileText,
} from "lucide-react";

export default function Home() {
  const [projects] = useState<Project[]>(mockProjects);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");

  return (
    <div className="min-h-screen bg-background grain">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
              <Scroll className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="font-serif text-xl font-bold text-foreground tracking-tight">
                Logion
              </h1>
              <p className="text-[10px] text-muted-foreground tracking-widest uppercase">
                Ancient Greek Audio Timestamping
              </p>
            </div>
          </div>

          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger asChild>
              <Button data-testid="button-new-project" className="gap-2">
                <Plus className="h-4 w-4" />
                New Project
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="font-serif text-xl">
                  Create New Project
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-4">
                <div className="space-y-2">
                  <Label htmlFor="project-name">Project Name</Label>
                  <Input
                    id="project-name"
                    data-testid="input-project-name"
                    placeholder="e.g., Iliad Book 2"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Text File</Label>
                  <div
                    data-testid="dropzone-text"
                    className="border-2 border-dashed border-border rounded-lg p-6 text-center hover:border-primary/50 hover:bg-primary/5 transition-colors cursor-pointer"
                  >
                    <FileText className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">
                      Drop text file here or click to browse
                    </p>
                    <p className="text-xs text-muted-foreground/70 mt-1">
                      Plain text with ## section markers
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Audio File</Label>
                  <div
                    data-testid="dropzone-audio"
                    className="border-2 border-dashed border-border rounded-lg p-6 text-center hover:border-primary/50 hover:bg-primary/5 transition-colors cursor-pointer"
                  >
                    <Music className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">
                      Drop audio file here or click to browse
                    </p>
                    <p className="text-xs text-muted-foreground/70 mt-1">
                      MP3, M4A, or WAV (large files supported)
                    </p>
                  </div>
                </div>

                <Button
                  data-testid="button-create-project"
                  className="w-full"
                  disabled={!newProjectName.trim()}
                >
                  <Upload className="h-4 w-4 mr-2" />
                  Create Project
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        <div className="mb-8">
          <h2 className="font-serif text-2xl font-semibold text-foreground mb-2">
            Your Projects
          </h2>
          <p className="text-muted-foreground">
            Select a project to continue timestamping or create a new one.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => (
            <Link key={project.id} href={`/project/${project.id}`}>
              <Card
                data-testid={`card-project-${project.id}`}
                className="p-5 hover:shadow-lg hover:border-primary/30 transition-all duration-200 cursor-pointer group"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                    <Scroll className="h-5 w-5 text-primary" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                </div>

                <h3 className="font-serif text-lg font-semibold text-foreground mb-1 group-hover:text-primary transition-colors">
                  {project.title}
                </h3>

                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-3">
                  <Music className="h-3 w-3" />
                  <span className="truncate">{project.audioFilename}</span>
                </div>

                <div className="flex items-center gap-4 text-xs text-muted-foreground pt-3 border-t border-border">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDuration(project.audioDurationMs)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              </Card>
            </Link>
          ))}

          <Card
            data-testid="card-new-project"
            onClick={() => setIsCreateOpen(true)}
            className="p-5 border-dashed hover:border-primary/50 hover:bg-primary/5 transition-all duration-200 cursor-pointer flex flex-col items-center justify-center min-h-[180px]"
          >
            <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-3">
              <Plus className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium text-muted-foreground">
              Create New Project
            </p>
          </Card>
        </div>
      </main>
    </div>
  );
}
