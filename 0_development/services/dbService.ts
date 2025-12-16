import { openDB, DBSchema } from 'idb';
import { SopProject } from '../types';

interface SopDB extends DBSchema {
  projects: {
    key: string;
    value: SopProject;
    indexes: { 'by-created': number };
  };
}

const DB_NAME = 'sop-architect-db';
const DB_VERSION = 1;

export const initDB = async () => {
  return openDB<SopDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('projects')) {
        const store = db.createObjectStore('projects', {
          keyPath: 'id',
        });
        store.createIndex('by-created', 'created');
      }
    },
  });
};

export const saveProject = async (project: SopProject) => {
  const db = await initDB();
  return db.put('projects', project);
};

export const getAllProjects = async (): Promise<SopProject[]> => {
  const db = await initDB();
  return db.getAllFromIndex('projects', 'by-created');
};

export const getProject = async (id: string): Promise<SopProject | undefined> => {
  const db = await initDB();
  return db.get('projects', id);
};

export const deleteProject = async (id: string) => {
  const db = await initDB();
  return db.delete('projects', id);
};