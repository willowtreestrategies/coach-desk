import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export const APP_ORIGIN = 'http://127.0.0.1:4173';
export const API_ORIGIN = 'http://127.0.0.1:4174';
export const FIXTURE_TIME = '2026-11-18T14:00:00Z';
export const PROJECT_PATH = '/project-site/';
export const LONG_WORKOUT = 'WeekendLongRunWithWarmupAndLongTempoIntervalsFollowedByCooldown';
const LONG_NAME = 'TessAlexandraCatherineMargaretElizabethHannahIsabella Reed';
const SELF = { id: 'i41000', name: 'Avery Coach', icu_permission: 'WRITE' };
const FIRST = { id: 'i41001', name: 'Nora Vale', icu_permission: 'WRITE', icu_coach: true };
const SECOND = { id: 'i41002', name: 'Tess Reed', icu_permission: 'WRITE', icu_coach: true };
const FOLLOWED = { id: 'i41003', name: 'Riley Moss', icu_permission: 'READ', icu_coach: false };
const MANUAL = { id: '41004', name: 'Zoe Hart', icu_permission: 'WRITE', icu_coach: true };
const TEXT = '- 4mi Z2 Pace';
const FIT_FIXTURE = Buffer.from('mock FIT workout');
const MODES = ['standard', 'runner-403', 'limited-activities', 'partial-workout', 'cleanup-429', 'no-test-steps', 'edit-error', 'copy-error', 'file-workout', 'race-error', 'mobile-layout'];
const RACE_CATEGORIES = ['RACE_A', 'RACE_B', 'RACE_C'];

function calendarDay(now, delta = 0){
  const day = new Date(now);
  day.setUTCDate(day.getUTCDate() + delta);
  return day.toISOString().slice(0, 10);
}

function session(now, mode){
  const day = (d) => calendarDay(now, d);
  const event = (id, d, name, copy = {}) => ({
    id, category: 'WORKOUT', type: 'Run', name, start_date_local: day(d) + 'T00:00:00',
    description: TEXT, distance: 6437.376, moving_time: 2180, ...copy
  });
  const race = (id, d, name, category) => ({ id, category, name, type: 'Run', start_date_local: day(d) + 'T00:00:00' });
  const activity = (id, d, name, extra = {}) => ({
    id, start_date_local: day(d) + 'T08:12:00', type: 'Run', name, distance: 6437.376,
    moving_time: 2160, elapsed_time: 2175, average_heartrate: 147, icu_training_load: 46,
    icu_rpe: 4, source: 'COROS', device_name: 'COROS PACE 3', ...extra
  });
  const wellness = Array.from({ length: 116 }, (_, i) => ({
    id: day(i - 115), ctl: 41.2 + i / 30, atl: 39.5 + (i % 12) / 2,
    restingHR: 49 + i % 3, hrv: 68 + i % 6, soreness: 0, injury: null
  }));
  const a = [
    activity('i44001', 0, 'Morning loop', { paired_event_id: 6101 }),
    activity('i44002', -1, 'Moved threshold', { paired_event_id: 6103, distance: 8000 }),
    activity('i44003', -2, 'Park loop'),
    activity('i44004', -1, 'Commute ride', { type: 'Ride', start_date_local: day(-1) + 'T16:30:00' })
  ];
  const b = [
    activity('i44005', -1, 'Creek trail', { type: 'TrailRun', source: 'SUUNTO', device_name: 'Suunto Race S' })
  ];
  for (let i = 1; i <= 14; i++){
    a.push(activity('i441' + i, -i * 7, 'Easy miles'));
    b.push(activity('i442' + i, -i * 7, 'Easy miles', { source: 'SUUNTO', device_name: 'Suunto Race S' }));
  }
  const events = {
    [SELF.id]: [],
    [FIRST.id]: [
      event(6101, 0, 'Easy four'), event(6102, -1, 'Tuesday easy'),
      event(6103, -2, 'Monday threshold'), event(6104, -2, 'Monday easy'),
      event(6106, -1, 'Pool session', { type: 'Swim', distance: 1200, description: '- 1200mtr Z2 HR' }),
      event(6107, 4, 'Weekend long run', {
        distance: 12000, start_date_local: day(4) + 'T08:30:00', end_date_local: day(5) + 'T00:00:00', uid: 'fixture-long-run'
      }),
      event(6108, 2, 'Travel day', { category: 'NOTE', description: 'Out of town.' }),
      race(6301, 122, 'Spring marathon', 'RACE_A'), race(6302, -2, 'Autumn 10K', 'RACE_B'),
      race(6303, 49, 'Cedar Half', 'RACE_C'), race(6304, 62, 'Winter 10K', 'RACE_B')
    ],
    [SECOND.id]: [event(6105, -1, 'Trail easy'), event(6109, 4, 'Sunday steady'), race(6305, 0, 'Creek 5K', 'RACE_A')],
    [MANUAL.id]: []
  };
  if (mode === 'file-workout'){
    events[FIRST.id].push(event(6110, 3, 'Imported workout', { description: null, workout_doc: { steps: [{ duration: 600 }] } }));
  }
  if (mode === 'limited-activities' || mode === 'mobile-layout'){
    const stravaStub = (id, d) => ({ id, start_date_local: day(d) + 'T10:21:00', source: 'STRAVA', _note: 'STRAVA activities are not available via the API' });
    b.push(stravaStub(990004201, 0));
    b.push({ id: 'i44008', start_date_local: day(-2) + 'T09:30:00', source: 'GARMIN_CONNECT', type: 'TrailRun', moving_time: 1920 });
    a.push(stravaStub('990004202', -2));
    a.push({
      id: 'i44006', start_date_local: day(0) + 'T10:45:00', source: 'GARMIN_CONNECT', name: 'Moved Garmin tempo',
      description: 'Settled into tempo after a slow start.', type: 'Run', device_name: 'Garmin Forerunner 265',
      distance: 3218.688, elapsed_time: 1200, average_heartrate: 151, icu_training_load: 18,
      paired_event_id: 6102, _note: 'GARMIN_CONNECT activity details are limited'
    });
    events[FIRST.id].push(event(6114, -2, 'Unclear easy'), event(6115, -2, 'Unclear tempo'));
    events[SECOND.id].push(event(6111, 0, 'Day of smooth strides'), event(6113, -2, 'Trail hills'));
  }
  if (mode === 'mobile-layout'){
    a[0].name = LONG_WORKOUT;
    events[FIRST.id].find(e => e.id === 6101).description = TEXT + '\n- ' + LONG_WORKOUT + ' 10m Z2 Pace';
    events[FIRST.id].find(e => e.id === 6107).name = LONG_WORKOUT;
    events[SECOND.id].find(e => e.id === 6305).name = LONG_WORKOUT;
  }
  const messages = {
    i44001: [{
      id: 5101, type: 'NOTE', athlete_id: FIRST.id, activity_id: 'i44001', name: FIRST.name,
      created: day(0) + 'T09:00:00Z', content: 'Kept it easy and felt good.'
    }]
  };
  return {
    mode, events, messages, log: [], nextEvent: 7100, nextMessage: 5200,
    activities: { [SELF.id]: [], [FIRST.id]: a, [SECOND.id]: b, [MANUAL.id]: [] },
    wellness: { [SELF.id]: [], [FIRST.id]: wellness, [SECOND.id]: wellness, [MANUAL.id]: [] }
  };
}

function json(res, code, data){
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
const error = (res, status, message) => json(res, status, { status, error: message });

async function input(req){
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text || '{}');
}

function dateRange(records, url, field, activity = false){
  const oldest = url.searchParams.get('oldest') || '';
  const newest = url.searchParams.get('newest') || '9999-12-31';
  return records.filter(record => activity
    ? record[field] >= oldest && record[field] < newest
    : record[field].slice(0, 10) >= oldest && record[field].slice(0, 10) <= newest);
}

function workoutDoc(text){
  const steps = [];
  let section = steps;
  for (const line of text.split('\n').map(line => line.trim())){
    if (!line.startsWith('-')){
      const repeat = line.match(/\b(\d+)x$/i);
      section = steps;
      if (repeat){
        const group = { text: line, reps: Number(repeat[1]), steps: [] };
        steps.push(group);
        section = group.steps;
      }
      continue;
    }
    const match = line.match(/^-\s+(?:(.*?)\s+)?(\d+(?:\.\d+)?)(mtr|km|mi|m|s)\s+(?:Z[1-5]\s+(?:HR|Pace)|\d+:\d{2}(?:-\d+:\d{2})?\/(?:mi|km)\s+Pace)$/i);
    if (!match) continue;
    const [, label, amount, unit] = match;
    const meters = { mtr: 1, km: 1000, mi: 1609.344 }[unit];
    const step = meters ? { distance: Number(amount) * meters } : { duration: Number(amount) * (unit === 'm' ? 60 : 1) };
    if (label) step.text = label;
    section.push(step);
  }
  return { steps: steps.filter(step => !step.steps || step.steps.length) };
}

const profiles = [SELF, FIRST, SECOND, FOLLOWED, MANUAL];
const athlete = id => id === '0' ? SELF : profiles.find(a => a.id === id);

function listEvents(state, id, url){
  const categories = url.searchParams.get('category')?.split(',');
  return dateRange(state.events[id], url, 'start_date_local').filter(event => !categories || categories.includes(event.category));
}
async function eventRequest(req, res, url, state, profile, eventId, entry, download){
  const events = state.events[profile.id];
  if (req.method === 'GET' && !eventId) return json(res, 200, listEvents(state, profile.id, url));
  const index = events.findIndex(e => String(e.id) === eventId);
  if (download){
    if (req.method !== 'GET' || index < 0 || eventId !== '6110') return error(res, 404, 'Workout file not found');
    return res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(FIT_FIXTURE);
  }
  if (req.method === 'GET' && index >= 0) return json(res, 200, events[index]);
  if (req.method === 'PUT' && index >= 0){
    const body = await input(req);
    entry.body = body;
    if (state.mode === 'edit-error' && !state.editFailed){
      state.editFailed = true;
      return error(res, 503, 'Temporary failure');
    }
    if (Object.keys(body).some(key => !['name', 'description', 'start_date_local', 'end_date_local'].includes(key)) ||
        (body.start_date_local && body.start_date_local > (body.end_date_local || events[index].end_date_local || '9999'))){
      return error(res, 400, 'Invalid event update');
    }
    const event = { ...events[index], ...body };
    if (body.description != null){
      event.workout_doc = workoutDoc(body.description);
      delete event.distance;
      delete event.moving_time;
    }
    events[index] = event;
    return json(res, 200, event);
  }
  if (req.method === 'POST' && !eventId){
    const body = await input(req);
    entry.body = body;
    const isRace = RACE_CATEGORIES.includes(body.category);
    const fromFile = body.filename === 'workout.fit' && body.file_contents_base64 === FIT_FIXTURE.toString('base64');
    if (!body.name || !['Run', 'Swim'].includes(body.type) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(body.start_date_local) ||
        (isRace ? body.type !== 'Run' : body.category !== 'WORKOUT' || !(body.description || fromFile || body.distance > 0 || body.moving_time > 0))){
      return error(res, 400, 'Invalid event');
    }
    const previous = url.searchParams.get('upsertOnUid') === 'true' && body.uid && events.find(e => e.uid === body.uid);
    const doc = fromFile ? { steps: [{ duration: 600 }] } : workoutDoc(body.description || '');
    const { file_contents_base64, filename, ...calendarFields } = body;
    const event = { ...calendarFields, id: previous?.id ?? state.nextEvent++, athlete_id: profile.id };
    if (!isRace) event.workout_doc = state.mode === 'no-test-steps' && profile.id === SELF.id ? { steps: [] } : doc;
    if (previous) events[events.indexOf(previous)] = event;
    else events.push(event);
    if (state.mode === 'partial-workout' && profile.id === SECOND.id && !previous) return error(res, 503, 'Temporary failure');
    if (state.mode === 'copy-error' && body.name === 'Tuesday easy' && !previous) return error(res, 503, 'Temporary failure');
    if (state.mode === 'race-error' && isRace && !previous) return error(res, 503, 'Temporary failure');
    // Exercise the app's single-event read when the POST omits workout_doc.
    const { workout_doc, ...sample } = event;
    return json(res, 200, profile.id === SELF.id ? sample : event);
  }
  if (req.method === 'DELETE' && index >= 0){
    if (state.mode === 'cleanup-429' && profile.id === SELF.id && !state.cleanupRateLimited){
      state.cleanupRateLimited = true;
      res.setHeader('Retry-After', '1');
      return error(res, 429, 'Too many requests');
    }
    const [deleted] = events.splice(index, 1);
    return json(res, 200, { id: deleted.id });
  }
  return error(res, 404, 'Event not found');
}

async function apiRequest(req, res, url, state){
  const { pathname } = url;
  const method = req.method;
  const entry = { method, path: pathname, query: Object.fromEntries(url.searchParams) };
  state.log.push(entry);
  if (pathname === '/api/v1/athletes' && method === 'GET'){
    const second = state.mode === 'mobile-layout' ? { ...SECOND, name: LONG_NAME } : SECOND;
    return json(res, 200, [SELF, FIRST, second, FOLLOWED]);
  }

  const message = pathname.match(/^\/api\/v1\/activity\/([^/]+)\/messages$/);
  if (message){
    const id = message[1];
    const act = Object.values(state.activities).flat().find(a => a.id === id);
    if (!act) return error(res, 404, 'Activity not found');
    if (act.source === 'STRAVA') return error(res, 422, 'Activity details unavailable');
    if (method === 'GET') return json(res, 200, state.messages[id] || []);
    if (method === 'POST'){
      const body = await input(req);
      entry.body = body;
      if (typeof body.content !== 'string' || !body.content.trim()) return error(res, 400, 'Comment is empty');
      const comment = {
        id: state.nextMessage++, athlete_id: SELF.id, name: SELF.name, activity_id: id,
        type: 'TEXT', content: body.content, created: new Date().toISOString()
      };
      (state.messages[id] ||= []).push(comment);
      return json(res, 200, { id: comment.id, new_chat: null });
    }
  }

  const resource = pathname.match(/^\/api\/v1\/athlete\/([^/]+)(?:\/(activities|wellness|events)(?:\/([^/]+)(\/download\.fit)?)?)?$/);
  if (!resource) return error(res, 404, 'Unknown endpoint');
  const [, id, name, eventId, download] = resource;
  const person = athlete(id);
  if (!person || person.id === FOLLOWED.id) return error(res, 403, 'Access denied');
  if (state.mode === 'runner-403' && person.id === SECOND.id && name) return error(res, 403, 'Access denied');
  if (name === 'events') return eventRequest(req, res, url, state, person, eventId, entry, download);
  if (method !== 'GET') return error(res, 405, 'Method not allowed');
  if (name === 'activities'){
    const rows = dateRange(state.activities[person.id], url, 'start_date_local', true);
    return json(res, 200, rows.sort((a, b) => b.start_date_local.localeCompare(a.start_date_local)));
  }
  if (name === 'wellness') return json(res, 200, dateRange(state.wellness[person.id], url, 'id'));
  return json(res, 200, person);
}

const assets = {
  'index.html': 'text/html; charset=utf-8',
  'manifest.webmanifest': 'application/manifest+json',
  'icons/apple-touch-icon.png': 'image/png',
  'icons/icon-192.png': 'image/png',
  'icons/icon-512.png': 'image/png'
};

function start(){
  const sessions = new Map([['coach-desk-test', session(Date.now(), 'standard')]]);
  const mock = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, API_ORIGIN);
      if (req.headers.origin === APP_ORIGIN){
        res.setHeader('Access-Control-Allow-Origin', APP_ORIGIN);
        res.setHeader('Vary', 'Origin');
      }
      if (req.method === 'OPTIONS'){
        res.writeHead(204, {
          'Access-Control-Allow-Headers': 'authorization, content-type',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE'
        });
        return res.end();
      }
      if (url.pathname === '/__test__/sessions' && req.method === 'POST'){
        const { mode = 'standard' } = await input(req);
        if (!MODES.includes(mode)) return error(res, 400, 'Unknown fixture mode');
        const key = randomUUID();
        sessions.set(key, session(FIXTURE_TIME, mode));
        return json(res, 201, { key });
      }
      const inspection = url.pathname.match(/^\/__test__\/sessions\/([a-f0-9-]+)$/);
      if (inspection && req.method === 'GET' && sessions.has(inspection[1])){
        const { log, events, messages } = sessions.get(inspection[1]);
        return json(res, 200, { log, events, messages });
      }
      const basic = req.headers.authorization?.match(/^Basic (.+)$/);
      const token = basic && Buffer.from(basic[1], 'base64').toString('utf8').match(/^API_KEY:(.+)$/)?.[1];
      const state = sessions.get(token);
      if (!state) return error(res, 401, 'Unauthorized');
      return await apiRequest(req, res, url, state);
    } catch (e) {
      if (!res.headersSent) return error(res, 500, 'Mock request failed');
      res.end();
    }
  });
  mock.listen(new URL(API_ORIGIN).port, '127.0.0.1');

  const site = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, APP_ORIGIN);
    const relativePath = pathname.startsWith(PROJECT_PATH) ? pathname.slice(PROJECT_PATH.length) : pathname.slice(1);
    const name = relativePath || 'index.html';
    if (pathname === '/favicon.ico') return res.writeHead(204).end();
    if (!Object.hasOwn(assets, name)) return res.writeHead(404).end();
    try {
      const bytes = await readFile(new URL('../' + name, import.meta.url));
      res.writeHead(200, { 'Content-Type': assets[name], 'Cache-Control': 'no-store' }).end(bytes);
    } catch (e) { res.writeHead(404).end(); }
  });
  site.listen(new URL(APP_ORIGIN).port, '127.0.0.1');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) start();
