// The team: default teams and roles, useTeam (members and invites, live), and the rules for who a task is "for" and who may delete it.
import { useState, useEffect } from 'react';
import { onCloudStatus, cloudMe, onCloudTeam, cloudTeam as cloudTeamNow } from '../cloud.js';
import { norm } from './base.js';
import { setPersonKey } from './people.js';

/* =========================================================
   The team (0.20): members, their access, job roles and teams
   ========================================================= */
export const DEFAULT_TEAMS = ['Design', 'Web', 'Mobile', 'Backend', 'QA', 'Marketing', 'WordPress'].map(name => ({ id: name.toLowerCase(), name }));
export const DEFAULT_ROLES = [
  ['Product Designer', 'Design'], ['Graphics Designer', 'Design'],
  ['Web Frontend Developer', 'Development'], ['Mobile Frontend Developer', 'Development'], ['Backend Developer', 'Development'], ['QA', 'Development'], ['WordPress Developer', 'Development'],
  ['SM Marketing & SEO', 'Marketing'], ['Email Marketing', 'Marketing'],
  ['Product Owner', 'Management'], ['Project Manager', 'Management'],
].map(([name, group]) => ({ id: norm(name).replace(/[^a-z0-9]+/g, '-'), name, group }));
export const ACCESS_LABEL = { owner: 'Owner', admin: 'Admin', member: 'Member' };
// Who you are in the team. Not in a team (cloud sync off, or a Supabase project without the teams
// update): on is false and everything works as before.
export function useTeam() {
  const [t, setT] = useState({ members: [], invites: [] });
  const c = useCloud();
  useEffect(() => onCloudTeam(x => setT({ ...x })), []);
  const signedIn = !['off', 'signin', 'loading', 'notinvited', 'removed'].includes(c.phase);
  const access = signedIn ? c.access || null : null;
  const uid = cloudMe();
  useEffect(() => { if (access && uid) setPersonKey(uid); }, [access, uid]);
  const me = t.members.find(m => m.id === uid) || null;
  return { on: !!access, access, admin: access === 'owner' || access === 'admin', owner: access === 'owner', me, uid, members: t.members, invites: t.invites };
}
export const teamNames = (ids, teams) => (ids || []).map(id => (teams.find(x => x.id === id) || {}).name || id);
export const roleName = (id, roles) => (roles.find(r => r.id === id || norm(r.name) === norm(id)) || {}).name || id || '';
// A typed assignee from before teams ("Ayesha") belongs to the member with that name, or that first name.
export function memberFor(name, members) {
  const n = norm(name); if (!n) return null;
  return members.find(m => norm(m.name) === n) || (members.filter(m => norm(m.name).split(' ')[0] === n).length === 1 ? members.find(m => norm(m.name).split(' ')[0] === n) : null);
}
// "For me": your teams' tasks, plus ones assigned to you or made by you. Tasks not tagged with a team
// yet show to the Owner and Admins, so they can be sorted out.
export const isForMe = (t, team) => {
  if (!team.on) return true;
  const mine = (team.me && team.me.teams) || [];
  if ((t.teams || []).some(x => mine.includes(x))) return true;
  if (t.createdBy && t.createdBy === team.uid) return true;
  const m = memberFor(t.assignee, team.members);
  if (m && m.id === team.uid) return true;
  return !(t.teams || []).length && team.admin;
};
export const canDelete = (t, team) => !team.on || team.admin || (t && t.createdBy === team.uid);
export const cloudTeamCount = () => { const t = cloudTeamNow(); return t.members.length + t.invites.length; };
export function useCloud() {
  const [st, setSt] = useState({ phase: 'loading' });
  useEffect(() => onCloudStatus(x => setSt({ ...x })), []);
  return st;
}
