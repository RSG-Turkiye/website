import { getCollection } from 'astro:content';
import { boardsFor, type Board } from '../data/boards';

/** Past boards in one language, newest year first. */
export const getBoards = async (lang: 'en' | 'tr'): Promise<Board[]> =>
  boardsFor((await getCollection('boards')).map((e) => e.data), lang);
