// Suggest projects for a task from the words in its name.
// A project is suggested only when a whole word of the task name matches the
// start of a word in the project's name ("Hey Elijah thumbnail" → Hey Elijah),
// so short or common words don't pull in unrelated projects.

const IGNORE = new Set([
  "the", "and", "for", "with", "from", "into", "onto", "this", "that", "these", "those", "our", "your",
  "about", "all", "new", "get", "out", "off", "via", "per", "its", "are", "was", "will", "can", "not",
]);

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

export function suggestProjects<T extends { id: string; name: string }>(taskName: string, projects: T[], limit = 3): T[] {
  const allTaskWords = words(taskName);
  const taskWords = [...new Set(allTaskWords.filter(w => w.length >= 3 && !IGNORE.has(w)))];
  const taskPhrase = ` ${allTaskWords.join(" ")} `;
  if (allTaskWords.length === 0) return [];

  return projects
    .map(p => {
      const projectWords = words(p.name);
      let score = 0;
      // The whole project name appears in the task name (catches short names like "All On")
      if (projectWords.length > 0 && taskPhrase.includes(` ${projectWords.join(" ")} `)) score += 3;
      for (const pw of projectWords) {
        if (taskWords.includes(pw)) score += 2;                             // same word
        else if (taskWords.some(w => pw.startsWith(w))) score += 1;         // "afrex" → AfreximBank
        else if (pw.length >= 4 && taskWords.some(w => w.startsWith(pw))) score += 1; // "elijahs" → Elijah
      }
      return { p, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map(x => x.p);
}
