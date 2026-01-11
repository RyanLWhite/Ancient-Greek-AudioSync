import {
  projects,
  sections,
  lines,
  type Project,
  type InsertProject,
  type Section,
  type InsertSection,
  type Line,
  type InsertLine,
} from "@shared/schema";
import { db } from "./db";
import { eq, and, desc, asc } from "drizzle-orm";

// Storage interface for all CRUD operations
export interface IStorage {
  // Projects
  createProject(userId: string, project: InsertProject): Promise<Project>;
  getProject(id: string, userId: string): Promise<Project | undefined>;
  listProjects(userId: string): Promise<Project[]>;
  updateProject(id: string, userId: string, updates: Partial<InsertProject>): Promise<Project | undefined>;
  deleteProject(id: string, userId: string): Promise<boolean>;

  // Sections
  createSection(section: InsertSection): Promise<Section>;
  getSectionsByProject(projectId: string): Promise<Section[]>;
  updateSection(id: string, updates: Partial<InsertSection>): Promise<Section | undefined>;
  deleteSection(id: string): Promise<boolean>;

  // Lines
  createLine(line: InsertLine): Promise<Line>;
  getLinesByProject(projectId: string): Promise<Line[]>;
  getLinesBySection(sectionId: string): Promise<Line[]>;
  updateLine(id: string, updates: Partial<InsertLine>): Promise<Line | undefined>;
  deleteLine(id: string): Promise<boolean>;
  bulkUpdateLinePositions(lineUpdates: { id: string; position: number }[]): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // Projects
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

  // Sections
  async createSection(section: InsertSection): Promise<Section> {
    const [created] = await db.insert(sections).values(section).returning();
    return created;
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

  // Lines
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
    // Update positions in a transaction
    await db.transaction(async (tx) => {
      for (const { id, position } of lineUpdates) {
        await tx
          .update(lines)
          .set({ position, updatedAt: new Date() })
          .where(eq(lines.id, id));
      }
    });
  }
}

export const storage = new DatabaseStorage();
