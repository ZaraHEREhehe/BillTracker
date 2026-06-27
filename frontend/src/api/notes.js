import { request } from './client';

/**
 * Fetch all notes belonging to the authenticated user, newest first.
 * GET /notes/ → NoteOut[]  ({ id, text, createdAt })
 */
export async function getNotes() {
  const res = await request('/notes/');
  if (!res.ok) throw new Error(`Failed to load notes (${res.status})`);
  return res.json();
}

/**
 * Create a new note.
 * POST /notes/ { text } → NoteOut
 */
export async function createNote(text) {
  const res = await request('/notes/', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`Failed to save note (${res.status})`);
  return res.json();
}

/**
 * Delete a note by ID (ownership enforced server-side).
 * DELETE /notes/{id} → 204
 */
export async function deleteNote(noteId) {
  const res = await request(`/notes/${noteId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Failed to delete note (${res.status})`);
}
