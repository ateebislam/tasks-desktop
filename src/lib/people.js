/* Who is signed in and who is on the team, for code that runs outside React.
   These are plain variables with a set… function each. App.jsx sets them whenever the team changes;
   everything else only reads them. */

export let meNow = null; // the signed-in person, for code outside React (Do not disturb mutes desktop notifications)
export const setMeNow = u => { meNow = u; };

/* Timers per person (0.20). Each person's timer and time log live inside the task under their own
   field, "tm_<person>": { at, dev, spent, ss }, so two people timing the same task never clash and the
   cloud merges them field by field. Time logged before 0.20 stays in the old fields (timeSpent, sessions).
   In memory a task shows *your* timer in the usual fields (timerStartedAt, timerDevice), with everyone's
   time added up in timeSpent and sessions; it's turned back into the saved form before it's written. */
export let personKey = (() => { try { return localStorage.getItem('tasks-person') || 'local'; } catch (e) { return 'local'; } })();
export const setPersonKey = k => { if (!k || k === personKey) return; personKey = k; try { localStorage.setItem('tasks-person', k); } catch (e) {} };
// Searching people by name, role or team (filled in by the app while you're in a team).
export let peopleMeta = {}, teamMode = false;
export const setPeopleMeta = v => { peopleMeta = v; }, setTeamMode = v => { teamMode = v; };
// Names that more than one teammate has (0.20.3): your photo isn't shown for those, since it may be the other person.
export let nameClash = new Set();
export const setNameClash = v => { nameClash = v; };
