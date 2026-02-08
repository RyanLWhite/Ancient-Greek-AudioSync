import {
  projects,
  sections,
  subsections,
  lines,
  type Project,
  type InsertProject,
  type Section,
  type InsertSection,
  type Subsection,
  type InsertSubsection,
  type Line,
  type InsertLine,
} from "@shared/schema";
import { db } from "./db";
import { eq, and, desc, asc, gt, sql } from "drizzle-orm";

export interface IStorage {
  createProject(userId: string, project: InsertProject): Promise<Project>;
  getProject(id: string, userId: string): Promise<Project | undefined>;
  listProjects(userId: string): Promise<Project[]>;
  updateProject(id: string, userId: string, updates: Partial<InsertProject>): Promise<Project | undefined>;
  deleteProject(id: string, userId: string): Promise<boolean>;

  createSection(section: InsertSection): Promise<Section>;
  getSection(id: string): Promise<Section | undefined>;
  getSectionsByProject(projectId: string): Promise<Section[]>;
  updateSection(id: string, updates: Partial<InsertSection>): Promise<Section | undefined>;
  deleteSection(id: string): Promise<boolean>;
  appendLinesToSection(sectionId: string, texts: string[]): Promise<Line[]>;

  createSubsection(subsection: InsertSubsection): Promise<Subsection>;
  getSubsection(id: string): Promise<Subsection | undefined>;
  getSubsectionsBySection(sectionId: string): Promise<Subsection[]>;
  getSubsectionsByProject(projectId: string): Promise<Subsection[]>;
  updateSubsection(id: string, updates: Partial<InsertSubsection>): Promise<Subsection | undefined>;
  deleteSubsection(id: string): Promise<boolean>;

  createLine(line: InsertLine): Promise<Line>;
  getLinesByProject(projectId: string): Promise<Line[]>;
  getLinesBySection(sectionId: string): Promise<Line[]>;
  getLine(id: string): Promise<Line | undefined>;
  updateLine(id: string, updates: Partial<InsertLine>): Promise<Line | undefined>;
  deleteLine(id: string): Promise<boolean>;
  bulkUpdateLinePositions(lineUpdates: { id: string; position: number }[]): Promise<void>;
  insertLineAfter(afterLineId: string, text: string): Promise<Line>;
  renumberProjectLines(projectId: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async createProject(userId: string, project: InsertProject): Promise<Project> {
    const [created] = await db
      .insert(projects)
      .values({ ...project, userId })
      .returning();
    return created;
  }

  async getProject(id: string, userId: string): Promise<Project | undefined> {
    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)));
    return project;
  }

  async listProjects(userId: string): Promise<Project[]> {
    return db
      .select()
      .from(projects)
      .where(eq(projects.userId, userId))
      .orderBy(desc(projects.updatedAt));
  }

  async updateProject(
    id: string,
    userId: string,
    updates: Partial<InsertProject>
  ): Promise<Project | undefined> {
    const [updated] = await db
      .update(projects)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .returning();
    return updated;
  }

  async deleteProject(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async createSection(section: InsertSection): Promise<Section> {
    const [created] = await db.insert(sections).values(section).returning();
    return created;
  }

  async getSection(id: string): Promise<Section | undefined> {
    const [section] = await db.select().from(sections).where(eq(sections.id, id));
    return section;
  }

  async getSectionsByProject(projectId: string): Promise<Section[]> {
    return db
      .select()
      .from(sections)
      .where(eq(sections.projectId, projectId))
      .orderBy(asc(sections.position));
  }

  async updateSection(id: string, updates: Partial<InsertSection>): Promise<Section | undefined> {
    const [updated] = await db
      .update(sections)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(sections.id, id))
      .returning();
    return updated;
  }

  async deleteSection(id: string): Promise<boolean> {
    const result = await db.delete(sections).where(eq(sections.id, id));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async appendLinesToSection(sectionId: string, texts: string[]): Promise<Line[]> {
    const section = await this.getSection(sectionId);
    if (!section) {
      throw new Error("Section not found");
    }

    const projectLines = await this.getLinesByProject(section.projectId);
    const projectSections = await this.getSectionsByProject(section.projectId);
    
    const sectionLines = projectLines.filter((l) => l.sectionId === sectionId);
    
    let basePosition: number;
    
    if (sectionLines.length > 0) {
      basePosition = Math.max(...sectionLines.map((l) => l.position));
    } else {
      const precedingSections = projectSections.filter((s) => s.position < section.position);
      const precedingSectionIds = new Set(precedingSections.map((s) => s.id));
      const linesInPrecedingSections = projectLines.filter((l) => precedingSectionIds.has(l.sectionId));
      
      if (linesInPrecedingSections.length > 0) {
        basePosition = Math.max(...linesInPrecedingSections.map((l) => l.position));
      } else {
        basePosition = 0;
      }
    }
    
    const linesToShift = projectLines.filter((l) => l.position > basePosition);

    const newLines = await db.transaction(async (tx) => {
      for (const line of linesToShift) {
        await tx
          .update(lines)
          .set({ position: line.position + texts.length, updatedAt: new Date() })
          .where(eq(lines.id, line.id));
      }

      const insertedLines: Line[] = [];
      for (let i = 0; i < texts.length; i++) {
        const [newLine] = await tx
          .insert(lines)
          .values({
            projectId: section.projectId,
            sectionId: sectionId,
            text: texts[i],
            startMs: null,
            endMs: null,
            position: basePosition + i + 1,
            needsReview: true,
          })
          .returning();
        insertedLines.push(newLine);
      }

      return insertedLines;
    });

    return newLines;
  }

  async createSubsection(subsection: InsertSubsection): Promise<Subsection> {
    const [created] = await db.insert(subsections).values(subsection).returning();
    return created;
  }

  async getSubsection(id: string): Promise<Subsection | undefined> {
    const [subsection] = await db.select().from(subsections).where(eq(subsections.id, id));
    return subsection;
  }

  async getSubsectionsBySection(sectionId: string): Promise<Subsection[]> {
    return db
      .select()
      .from(subsections)
      .where(eq(subsections.sectionId, sectionId))
      .orderBy(asc(subsections.position));
  }

  async getSubsectionsByProject(projectId: string): Promise<Subsection[]> {
    return db
      .select()
      .from(subsections)
      .where(eq(subsections.projectId, projectId))
      .orderBy(asc(subsections.position));
  }

  async updateSubsection(id: string, updates: Partial<InsertSubsection>): Promise<Subsection | undefined> {
    const [updated] = await db
      .update(subsections)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(subsections.id, id))
      .returning();
    return updated;
  }

  async deleteSubsection(id: string): Promise<boolean> {
    await db
      .update(lines)
      .set({ subsectionId: null, updatedAt: new Date() })
      .where(eq(lines.subsectionId, id));
    const result = await db.delete(subsections).where(eq(subsections.id, id));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async createLine(line: InsertLine): Promise<Line> {
    const [created] = await db.insert(lines).values(line).returning();
    return created;
  }

  async getLinesByProject(projectId: string): Promise<Line[]> {
    return db
      .select()
      .from(lines)
      .where(eq(lines.projectId, projectId))
      .orderBy(asc(lines.position));
  }

  async getLinesBySection(sectionId: string): Promise<Line[]> {
    return db
      .select()
      .from(lines)
      .where(eq(lines.sectionId, sectionId))
      .orderBy(asc(lines.position));
  }

  async updateLine(id: string, updates: Partial<InsertLine>): Promise<Line | undefined> {
    const [updated] = await db
      .update(lines)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(lines.id, id))
      .returning();
    return updated;
  }

  async deleteLine(id: string): Promise<boolean> {
    const result = await db.delete(lines).where(eq(lines.id, id));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async bulkUpdateLinePositions(lineUpdates: { id: string; position: number }[]): Promise<void> {
    await db.transaction(async (tx) => {
      for (const { id, position } of lineUpdates) {
        await tx
          .update(lines)
          .set({ position, updatedAt: new Date() })
          .where(eq(lines.id, id));
      }
    });
  }

  async getLine(id: string): Promise<Line | undefined> {
    const [line] = await db.select().from(lines).where(eq(lines.id, id));
    return line;
  }

  async insertLineAfter(afterLineId: string, text: string): Promise<Line> {
    const afterLine = await this.getLine(afterLineId);
    if (!afterLine) {
      throw new Error("Line not found");
    }

    const projectLines = await this.getLinesByProject(afterLine.projectId);
    const linesToShift = projectLines.filter((l) => l.position > afterLine.position);

    const [newLine] = await db.transaction(async (tx) => {
      for (const line of linesToShift) {
        await tx
          .update(lines)
          .set({ position: line.position + 1, updatedAt: new Date() })
          .where(eq(lines.id, line.id));
      }

      return tx
        .insert(lines)
        .values({
          projectId: afterLine.projectId,
          sectionId: afterLine.sectionId,
          subsectionId: afterLine.subsectionId,
          text,
          startMs: null,
          endMs: null,
          position: afterLine.position + 1,
          needsReview: true,
        })
        .returning();
    });

    return newLine;
  }

  async renumberProjectLines(projectId: string): Promise<void> {
    const allLines = await this.getLinesByProject(projectId);
    await db.transaction(async (tx) => {
      for (let i = 0; i < allLines.length; i++) {
        if (allLines[i].position !== i + 1) {
          await tx
            .update(lines)
            .set({ position: i + 1, updatedAt: new Date() })
            .where(eq(lines.id, allLines[i].id));
        }
      }
    });
  }
}

export const storage = new DatabaseStorage();
