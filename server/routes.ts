import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { db } from "./db";
import { projects, sections as sectionsTable, subsections as subsectionsTable, lines as linesTable } from "@shared/schema";
import { isAuthenticated } from "./replit_integrations/auth";
import { insertProjectSchema, insertSectionSchema, insertSubsectionSchema, insertLineSchema } from "@shared/schema";
import { z } from "zod";
import { fromZodError } from "zod-validation-error";
import { ObjectStorageService } from "./replit_integrations/object_storage/objectStorage";

function parseTextFile(content: string): { sections: Array<{ title: string; lines: string[] }> } {
  const rawLines = content.split('\n');
  const sections: Array<{ title: string; lines: string[] }> = [];
  let currentSection: { title: string; lines: string[] } | null = null;

  for (const line of rawLines) {
    const trimmedLine = line.trim();
    
    if (trimmedLine.startsWith('##')) {
      if (currentSection && currentSection.lines.length > 0) {
        sections.push(currentSection);
      }
      currentSection = {
        title: trimmedLine,
        lines: []
      };
    } else if (trimmedLine.length > 0 && currentSection) {
      currentSection.lines.push(trimmedLine);
    } else if (trimmedLine.length > 0 && !currentSection) {
      currentSection = {
        title: '## Text',
        lines: [trimmedLine]
      };
    }
  }

  if (currentSection && currentSection.lines.length > 0) {
    sections.push(currentSection);
  }

  return { sections };
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  // ===== PROJECTS =====
  
  app.post("/api/projects", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const createSchema = z.object({
        title: z.string().min(1),
        audioFilename: z.string().min(1),
        audioStorageKey: z.string().optional(),
        textContent: z.string().min(1),
      });

      const { title, audioFilename, audioStorageKey, textContent } = createSchema.parse(req.body);

      const parsed = parseTextFile(textContent);

      const project = await storage.createProject(userId, {
        title,
        audioFilename,
        audioStorageKey: audioStorageKey || null,
        audioDurationMs: null,
      });

      let globalLinePosition = 1;
      for (let i = 0; i < parsed.sections.length; i++) {
        const sectionData = parsed.sections[i];
        const section = await storage.createSection({
          projectId: project.id,
          title: sectionData.title,
          startMs: null,
          endMs: null,
          position: i + 1,
        });

        for (const lineText of sectionData.lines) {
          await storage.createLine({
            projectId: project.id,
            sectionId: section.id,
            text: lineText,
            startMs: null,
            endMs: null,
            position: globalLinePosition++,
            needsReview: false,
          });
        }
      }

      res.json({ project, sectionsCreated: parsed.sections.length });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error creating project:", error);
      res.status(500).json({ message: "Failed to create project" });
    }
  });

  app.get("/api/projects", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const projects = await storage.listProjects(userId);
      res.json(projects);
    } catch (error) {
      console.error("Error listing projects:", error);
      res.status(500).json({ message: "Failed to list projects" });
    }
  });

  app.get("/api/projects/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const project = await storage.getProject(req.params.id, userId);
      
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      res.json(project);
    } catch (error) {
      console.error("Error fetching project:", error);
      res.status(500).json({ message: "Failed to fetch project" });
    }
  });

  app.patch("/api/projects/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const updates = insertProjectSchema.partial().parse(req.body);
      
      const updated = await storage.updateProject(req.params.id, userId, updates);
      
      if (!updated) {
        return res.status(404).json({ message: "Project not found" });
      }

      res.json(updated);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error updating project:", error);
      res.status(500).json({ message: "Failed to update project" });
    }
  });

  app.delete("/api/projects/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const deleted = await storage.deleteProject(req.params.id, userId);
      
      if (!deleted) {
        return res.status(404).json({ message: "Project not found" });
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting project:", error);
      res.status(500).json({ message: "Failed to delete project" });
    }
  });

  // ===== SECTIONS =====

  app.get("/api/projects/:projectId/sections", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const sections = await storage.getSectionsByProject(req.params.projectId);
      res.json(sections);
    } catch (error) {
      console.error("Error fetching sections:", error);
      res.status(500).json({ message: "Failed to fetch sections" });
    }
  });

  app.post("/api/projects/:projectId/sections", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const schema = z.object({
        title: z.string().min(1),
        texts: z.array(z.string()).optional(),
      });

      const { title, texts } = schema.parse(req.body);

      const existingSections = await storage.getSectionsByProject(req.params.projectId);
      const maxPosition = existingSections.length > 0
        ? Math.max(...existingSections.map((s) => s.position))
        : 0;

      const section = await storage.createSection({
        projectId: req.params.projectId,
        title,
        startMs: null,
        endMs: null,
        position: maxPosition + 1,
      });

      let newLines: any[] = [];
      if (texts && texts.length > 0) {
        const nonEmptyTexts = texts.filter((t) => t.trim().length > 0);
        if (nonEmptyTexts.length > 0) {
          newLines = await storage.appendLinesToSection(section.id, nonEmptyTexts);
        }
      }

      res.json({ section, linesCreated: newLines.length });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error creating section:", error);
      res.status(500).json({ message: "Failed to create section" });
    }
  });

  app.post("/api/sections/:id/lines", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const schema = z.object({
        texts: z.array(z.string()).min(1, "At least one line is required"),
      });

      const { texts } = schema.parse(req.body);
      
      const nonEmptyTexts = texts.filter((t) => t.trim().length > 0);
      if (nonEmptyTexts.length === 0) {
        return res.status(400).json({ message: "No non-empty lines provided" });
      }

      const section = await storage.getSection(req.params.id);
      if (!section) {
        return res.status(404).json({ message: "Section not found" });
      }

      const project = await storage.getProject(section.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const newLines = await storage.appendLinesToSection(req.params.id, nonEmptyTexts);
      
      res.json(newLines);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error appending lines to section:", error);
      res.status(500).json({ message: "Failed to append lines" });
    }
  });

  app.patch("/api/sections/:id", isAuthenticated, async (req: any, res) => {
    try {
      const updates = insertSectionSchema.partial().parse(req.body);
      const updated = await storage.updateSection(req.params.id, updates);
      
      if (!updated) {
        return res.status(404).json({ message: "Section not found" });
      }

      res.json(updated);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error updating section:", error);
      res.status(500).json({ message: "Failed to update section" });
    }
  });

  app.delete("/api/sections/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;

      const section = await storage.getSection(req.params.id);
      if (!section) {
        return res.status(404).json({ message: "Section not found" });
      }

      const project = await storage.getProject(section.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const deleted = await storage.deleteSection(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: "Section not found" });
      }

      await storage.renumberProjectLines(section.projectId);

      const remainingSections = await storage.getSectionsByProject(section.projectId);
      for (let i = 0; i < remainingSections.length; i++) {
        if (remainingSections[i].position !== i + 1) {
          await storage.updateSection(remainingSections[i].id, { position: i + 1 });
        }
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting section:", error);
      res.status(500).json({ message: "Failed to delete section" });
    }
  });

  // ===== SUBSECTIONS =====

  app.get("/api/projects/:projectId/subsections", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const subs = await storage.getSubsectionsByProject(req.params.projectId);
      res.json(subs);
    } catch (error) {
      console.error("Error fetching subsections:", error);
      res.status(500).json({ message: "Failed to fetch subsections" });
    }
  });

  app.post("/api/sections/:sectionId/subsections", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const section = await storage.getSection(req.params.sectionId);
      if (!section) {
        return res.status(404).json({ message: "Section not found" });
      }

      const project = await storage.getProject(section.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const schema = z.object({
        title: z.string().min(1),
        lineIds: z.array(z.string()).optional(),
      });

      const { title, lineIds } = schema.parse(req.body);

      const existingSubs = await storage.getSubsectionsBySection(req.params.sectionId);
      const maxPosition = existingSubs.length > 0
        ? Math.max(...existingSubs.map((s) => s.position))
        : 0;

      const subsection = await storage.createSubsection({
        sectionId: req.params.sectionId,
        projectId: section.projectId,
        title,
        startMs: null,
        endMs: null,
        position: maxPosition + 1,
      });

      if (lineIds && lineIds.length > 0) {
        for (const lineId of lineIds) {
          await storage.updateLine(lineId, { subsectionId: subsection.id });
        }
      }

      res.json(subsection);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error creating subsection:", error);
      res.status(500).json({ message: "Failed to create subsection" });
    }
  });

  app.patch("/api/subsections/:id", isAuthenticated, async (req: any, res) => {
    try {
      const updates = insertSubsectionSchema.partial().parse(req.body);
      const updated = await storage.updateSubsection(req.params.id, updates);
      
      if (!updated) {
        return res.status(404).json({ message: "Subsection not found" });
      }

      res.json(updated);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error updating subsection:", error);
      res.status(500).json({ message: "Failed to update subsection" });
    }
  });

  app.delete("/api/subsections/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;

      const subsection = await storage.getSubsection(req.params.id);
      if (!subsection) {
        return res.status(404).json({ message: "Subsection not found" });
      }

      const project = await storage.getProject(subsection.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const deleted = await storage.deleteSubsection(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: "Subsection not found" });
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting subsection:", error);
      res.status(500).json({ message: "Failed to delete subsection" });
    }
  });

  app.post("/api/sections/:sectionId/split", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const section = await storage.getSection(req.params.sectionId);
      if (!section) {
        return res.status(404).json({ message: "Section not found" });
      }

      const project = await storage.getProject(section.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const schema = z.object({
        splitAfterLineId: z.string(),
        firstTitle: z.string().min(1),
        secondTitle: z.string().min(1),
      });

      const { splitAfterLineId, firstTitle, secondTitle } = schema.parse(req.body);

      const sectionLines = await storage.getLinesBySection(req.params.sectionId);
      const splitIndex = sectionLines.findIndex((l) => l.id === splitAfterLineId);
      if (splitIndex === -1) {
        return res.status(400).json({ message: "Split line not found in this section" });
      }

      const firstGroupLines = sectionLines.slice(0, splitIndex + 1);
      const secondGroupLines = sectionLines.slice(splitIndex + 1);

      if (secondGroupLines.length === 0) {
        return res.status(400).json({ message: "Cannot split after the last line" });
      }

      const existingSubs = await storage.getSubsectionsBySection(req.params.sectionId);
      const maxPos = existingSubs.length > 0
        ? Math.max(...existingSubs.map((s) => s.position))
        : 0;

      const sub1 = await storage.createSubsection({
        sectionId: req.params.sectionId,
        projectId: section.projectId,
        title: firstTitle,
        startMs: firstGroupLines[0]?.startMs ?? null,
        endMs: firstGroupLines[firstGroupLines.length - 1]?.endMs ?? null,
        position: maxPos + 1,
      });

      const sub2 = await storage.createSubsection({
        sectionId: req.params.sectionId,
        projectId: section.projectId,
        title: secondTitle,
        startMs: secondGroupLines[0]?.startMs ?? null,
        endMs: secondGroupLines[secondGroupLines.length - 1]?.endMs ?? null,
        position: maxPos + 2,
      });

      for (const line of firstGroupLines) {
        await storage.updateLine(line.id, { subsectionId: sub1.id });
      }
      for (const line of secondGroupLines) {
        await storage.updateLine(line.id, { subsectionId: sub2.id });
      }

      res.json({ subsections: [sub1, sub2] });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error splitting section:", error);
      res.status(500).json({ message: "Failed to split section" });
    }
  });

  // ===== LINES =====

  app.get("/api/projects/:projectId/lines", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const lines = await storage.getLinesByProject(req.params.projectId);
      res.json(lines);
    } catch (error) {
      console.error("Error fetching lines:", error);
      res.status(500).json({ message: "Failed to fetch lines" });
    }
  });

  app.patch("/api/lines/:id", isAuthenticated, async (req: any, res) => {
    try {
      const updates = insertLineSchema.partial().parse(req.body);
      const updated = await storage.updateLine(req.params.id, updates);
      
      if (!updated) {
        return res.status(404).json({ message: "Line not found" });
      }

      res.json(updated);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error updating line:", error);
      res.status(500).json({ message: "Failed to update line" });
    }
  });

  app.delete("/api/lines/:id", isAuthenticated, async (req: any, res) => {
    try {
      const line = await storage.getLine(req.params.id);
      if (!line) {
        return res.status(404).json({ message: "Line not found" });
      }

      const projectId = line.projectId;
      const deleted = await storage.deleteLine(req.params.id);
      
      if (!deleted) {
        return res.status(404).json({ message: "Line not found" });
      }

      await storage.renumberProjectLines(projectId);

      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting line:", error);
      res.status(500).json({ message: "Failed to delete line" });
    }
  });

  app.post("/api/lines/:id/insert-after", isAuthenticated, async (req: any, res) => {
    try {
      const schema = z.object({
        text: z.string().default(""),
      });

      const { text } = schema.parse(req.body);
      const newLine = await storage.insertLineAfter(req.params.id, text);
      
      res.json(newLine);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      if (error.message === "Line not found") {
        return res.status(404).json({ message: "Line not found" });
      }
      console.error("Error inserting line:", error);
      res.status(500).json({ message: "Failed to insert line" });
    }
  });

  app.post("/api/lines/reorder", isAuthenticated, async (req: any, res) => {
    try {
      const schema = z.object({
        updates: z.array(z.object({
          id: z.string(),
          position: z.number(),
        })),
      });

      const { updates } = schema.parse(req.body);
      await storage.bulkUpdateLinePositions(updates);
      
      res.json({ success: true });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error reordering lines:", error);
      res.status(500).json({ message: "Failed to reorder lines" });
    }
  });

  app.post("/api/projects/:projectId/renumber", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      await storage.renumberProjectLines(req.params.projectId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error renumbering lines:", error);
      res.status(500).json({ message: "Failed to renumber lines" });
    }
  });

  // ===== EXPORT =====

  app.get("/api/projects/:projectId/export/text", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const sections = await storage.getSectionsByProject(req.params.projectId);
      const lines = await storage.getLinesByProject(req.params.projectId);

      const sortedSections = [...sections].sort((a, b) => a.position - b.position);
      const sortedLines = [...lines].sort((a, b) => a.position - b.position);

      let text = `# ${project.title}\n`;
      text += `# Generated: ${new Date().toISOString()}\n\n`;

      for (const section of sortedSections) {
        text += `${section.title}\n\n`;
        
        const sectionLines = sortedLines.filter((l) => l.sectionId === section.id);
        for (const line of sectionLines) {
          text += `[line: ${line.id}] ${line.text}\n`;
        }
        text += `\n`;
      }

      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      const textFilename = `${project.title.replace(/[^a-zA-Z0-9\u0370-\u03FF\u1F00-\u1FFF_\- ]/g, "_")}_labeled.txt`;
      const textFilenameEncoded = encodeURIComponent(textFilename);
      res.setHeader("Content-Disposition", `attachment; filename="${textFilename.replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${textFilenameEncoded}`);
      res.send(text);
    } catch (error) {
      console.error("Error exporting labeled text:", error);
      res.status(500).json({ message: "Failed to export labeled text" });
    }
  });

  app.get("/api/projects/:projectId/export/yaml", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      
      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const sections = await storage.getSectionsByProject(req.params.projectId);
      const lines = await storage.getLinesByProject(req.params.projectId);

      const formatTimestamp = (ms: number | null): string | null => {
        if (ms === null) return null;
        const totalSeconds = ms / 1000;
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = (totalSeconds % 60).toFixed(2);
        return `"${minutes}:${seconds.padStart(5, "0")}"`;
      };

      const escapeYamlString = (str: string): string => {
        return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
      };

      let yaml = `# Logion Audio-Text Manifest\n`;
      yaml += `# Project: ${project.title}\n`;
      yaml += `# Audio: ${project.audioFilename}\n`;
      yaml += `# Generated: ${new Date().toISOString()}\n\n`;
      yaml += `project:\n`;
      yaml += `  title: ${escapeYamlString(project.title)}\n`;
      yaml += `  audio_file: ${escapeYamlString(project.audioFilename)}\n`;
      if (project.audioStorageKey) {
        yaml += `  audio_storage_key: ${escapeYamlString(project.audioStorageKey)}\n`;
      }
      yaml += `\nsections:\n`;

      for (const section of sections) {
        const sectionLines = lines.filter((l) => l.sectionId === section.id);
        yaml += `  - title: ${escapeYamlString(section.title.replace(/^##\s*/, ""))}\n`;
        const startTs = formatTimestamp(section.startMs);
        const endTs = formatTimestamp(section.endMs);
        yaml += `    start: ${startTs || "null"}\n`;
        yaml += `    end: ${endTs || "null"}\n`;
        yaml += `    lines:\n`;
        
        for (const line of sectionLines) {
          yaml += `      - text: ${escapeYamlString(line.text)}\n`;
          yaml += `        start: ${formatTimestamp(line.startMs) || "null"}\n`;
          yaml += `        end: ${formatTimestamp(line.endMs) || "null"}\n`;
          yaml += `        position: ${line.position}\n`;
          yaml += `        needs_review: ${line.needsReview}\n`;
        }
      }

      res.setHeader("Content-Type", "text/yaml");
      const yamlFilename = `${project.title.replace(/[^a-zA-Z0-9\u0370-\u03FF\u1F00-\u1FFF_\- ]/g, "_")}_manifest.yaml`;
      const yamlFilenameEncoded = encodeURIComponent(yamlFilename);
      res.setHeader("Content-Disposition", `attachment; filename="${yamlFilename.replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${yamlFilenameEncoded}`);
      res.send(yaml);
    } catch (error) {
      console.error("Error exporting YAML:", error);
      res.status(500).json({ message: "Failed to export YAML" });
    }
  });

  app.get("/api/projects/:projectId/export/json", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;

      const project = await storage.getProject(req.params.projectId, userId);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      const sections = await storage.getSectionsByProject(req.params.projectId);
      const allSubsections = await storage.getSubsectionsByProject(req.params.projectId);
      const lines = await storage.getLinesByProject(req.params.projectId);

      const sortedSections = [...sections].sort((a, b) => a.position - b.position);
      const sortedLines = [...lines].sort((a, b) => a.position - b.position);

      const includeAudio = req.query.includeAudio !== "false";
      let audioData: { base64: string; contentType: string } | null = null;
      if (includeAudio && project.audioStorageKey) {
        try {
          const objectStorageService = new ObjectStorageService();
          const objectFile = await objectStorageService.getObjectEntityFile(project.audioStorageKey);
          const [metadata] = await objectFile.getMetadata();
          const contentType = (metadata.contentType as string) || "audio/mpeg";

          const chunks: Buffer[] = [];
          const stream = objectFile.createReadStream();
          await new Promise<void>((resolve, reject) => {
            stream.on("data", (chunk: Buffer) => chunks.push(chunk));
            stream.on("end", resolve);
            stream.on("error", reject);
          });
          const buffer = Buffer.concat(chunks);
          audioData = {
            base64: buffer.toString("base64"),
            contentType,
          };
        } catch (audioErr) {
          console.warn("Could not include audio in export:", audioErr);
        }
      }

      const exportData: Record<string, any> = {
        formatVersion: "1.0",
        exportedAt: new Date().toISOString(),
        project: {
          title: project.title,
          audioFilename: project.audioFilename,
          audioDurationMs: project.audioDurationMs ?? null,
        },
        sections: sortedSections.map((section) => {
          const sectionSubs = allSubsections
            .filter((s) => s.sectionId === section.id)
            .sort((a, b) => a.position - b.position);
          
          return {
            title: section.title,
            position: section.position,
            startMs: section.startMs ?? null,
            endMs: section.endMs ?? null,
            subsections: sectionSubs.map((sub) => ({
              title: sub.title,
              position: sub.position,
              startMs: sub.startMs ?? null,
              endMs: sub.endMs ?? null,
            })),
            lines: sortedLines
              .filter((l) => l.sectionId === section.id)
              .map((line) => ({
                text: line.text,
                position: line.position,
                startMs: line.startMs ?? null,
                endMs: line.endMs ?? null,
                needsReview: line.needsReview,
                subsectionId: line.subsectionId ?? null,
              })),
          };
        }),
      };

      if (audioData) {
        exportData.audio = audioData;
      }

      const sanitizedTitle = project.title.replace(/[^a-zA-Z0-9\u0370-\u03FF\u1F00-\u1FFF_\- ]/g, "_");
      res.setHeader("Content-Type", "application/json");
      const jsonFilenameEncoded = encodeURIComponent(`${sanitizedTitle}.logion.json`);
      res.setHeader("Content-Disposition", `attachment; filename="${sanitizedTitle.replace(/[^\x20-\x7E]/g, "_")}.logion.json"; filename*=UTF-8''${jsonFilenameEncoded}`);
      res.send(JSON.stringify(exportData, null, 2));
    } catch (error) {
      console.error("Error exporting JSON:", error);
      res.status(500).json({ message: "Failed to export JSON" });
    }
  });

  // ===== IMPORT =====

  const importLineSchema = z.object({
    text: z.string(),
    position: z.number(),
    startMs: z.number().nullable(),
    endMs: z.number().nullable(),
    needsReview: z.boolean().default(false),
  });

  const importSectionSchema = z.object({
    title: z.string(),
    position: z.number(),
    startMs: z.number().nullable(),
    endMs: z.number().nullable(),
    lines: z.array(importLineSchema),
  });

  const importProjectSchema = z.object({
    formatVersion: z.literal("1.0"),
    exportedAt: z.string().optional(),
    project: z.object({
      title: z.string().min(1),
      audioFilename: z.string().min(1),
      audioDurationMs: z.number().nullable().optional(),
    }),
    sections: z.array(importSectionSchema),
    audio: z.object({
      base64: z.string(),
      contentType: z.string(),
    }).optional(),
  });

  app.post("/api/projects/import", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const data = importProjectSchema.parse(req.body);

      let audioStorageKey: string | null = null;

      if (data.audio) {
        const objectStorageService = new ObjectStorageService();
        const uploadURL = await objectStorageService.getObjectEntityUploadURL();
        const audioBuffer = Buffer.from(data.audio.base64, "base64");

        const uploadResponse = await fetch(uploadURL, {
          method: "PUT",
          body: audioBuffer,
          headers: { "Content-Type": data.audio.contentType },
        });

        if (!uploadResponse.ok) {
          return res.status(500).json({ message: "Failed to upload audio file during import" });
        }

        audioStorageKey = objectStorageService.normalizeObjectEntityPath(uploadURL);
      }

      const sortedSections = [...data.sections].sort((a, b) => a.position - b.position);

      const result = await db.transaction(async (tx) => {
        const [project] = await tx
          .insert(projects)
          .values({
            userId,
            title: data.project.title,
            audioFilename: data.project.audioFilename,
            audioStorageKey,
            audioDurationMs: data.project.audioDurationMs ?? null,
          })
          .returning();

        for (const sectionData of sortedSections) {
          const [section] = await tx
            .insert(sectionsTable)
            .values({
              projectId: project.id,
              title: sectionData.title,
              startMs: sectionData.startMs,
              endMs: sectionData.endMs,
              position: sectionData.position,
            })
            .returning();

          const sortedLines = [...sectionData.lines].sort((a, b) => a.position - b.position);
          for (const lineData of sortedLines) {
            await tx.insert(linesTable).values({
              projectId: project.id,
              sectionId: section.id,
              text: lineData.text,
              startMs: lineData.startMs,
              endMs: lineData.endMs,
              position: lineData.position,
              needsReview: lineData.needsReview,
            });
          }
        }

        return project;
      });

      res.json({ project: result });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: fromZodError(error).message });
      }
      console.error("Error importing project:", error);
      res.status(500).json({ message: "Failed to import project" });
    }
  });

  return httpServer;
}
