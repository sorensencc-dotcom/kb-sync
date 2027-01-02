import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const folders = {
  'rewrite-labs': 'Rewrite Labs',
  'cast-iron-charlie': 'Cast Iron Charlie',
};
const defaultDriveRoot = 'G:/My Drive/Admin/Notebook Social Assets';
const root =
  process.env.NOTEBOOK_SOCIAL_DRIVE_DIR ||
  (fs.existsSync(defaultDriveRoot)
    ? defaultDriveRoot
    : (() => {
        const fallback = path.resolve('.kb_cache/notebook-social-assets');
        const reason = fs.existsSync('G:/My Drive')
          ? `${defaultDriveRoot} is missing (Drive mounted before bridge folder synced)`
          : 'G:/My Drive is not mounted';
        console.warn(`[SOCIAL-CREATION] ${reason}; staging assets in ${fallback}`);
        return fallback;
      })());
const cic = 'cast-iron-charlie';
const read = (file) =>
  JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const safe = (id) =>
  typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,100}$/i.test(id);
function writeNew(file, data) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  try {
    fs.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL);
  } finally {
    fs.unlinkSync(tmp);
  }
}
function digest(file) {
  const hash = createHash('sha256'),
    fd = fs.openSync(file, 'r'),
    buf = Buffer.alloc(1024 * 1024);
  try {
    let n;
    while ((n = fs.readSync(fd, buf)) > 0) hash.update(buf.subarray(0, n));
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}
function deliver(job, file, dir) {
  const { entry: e, id, opts: o, created } = job;
  const name = path.basename(file),
    dest = path.join(dir, name);
  const manifest = path.join(dir, path.parse(name).name + '.manifest.json');
  if (!fs.existsSync(dest))
    fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL);
  const size = fs.statSync(file).size;
  if (!size || fs.statSync(dest).size !== size || digest(file) !== digest(dest))
    throw Error('copy mismatch');
  const data = {
    brand: e.brand,
    asset_file: name,
    asset_type: e.asset_type,
    notebook_title: e.notebook_title,
    notebook_id: o.notebook,
    artifact_id: id,
    artifact_url:
      'https://notebook.google.com/notebook/' + o.notebook + '/artifact/' + id,
    focus_prompt: o.focus,
    style: e.style,
    generated_at: created,
    status: 'ready',
  };
  const done = { queue_id: e.id, artifact_id: id, asset_file: name };
  for (const [target, value] of [
    [manifest, data],
    [path.join(dir, e.id + '.done.json'), done],
  ]) {
    if (!fs.existsSync(target)) writeNew(target, value);
    else if (JSON.stringify(read(target)) !== JSON.stringify(value))
      throw Error('collision');
  }
}
function configure(o, e) {
  if (
    !safe(e.notebook_id) ||
    !e.notebook_title?.trim() ||
    !e.focus_prompt?.trim()
  )
    throw Error('invalid entry');
  const charlie = e.brand === cic;
  const styles = e.style.split(',').map((s) => s.trim());
  const allowed =
    o.type === 'video'
      ? charlie
        ? ['heritage']
        : ['whiteboard', 'classic']
      : o.type === 'audio'
        ? ['immersive']
        : charlie
          ? ['editorial']
          : ['bento_grid', 'professional'];
  o.style = styles.find((s) => allowed.includes(s));
  o.format = charlie ? 'explainer' : 'brief';
  o.orientation =
    e.orientation ||
    styles.find((s) => ['portrait', 'square', 'landscape'].includes(s)) ||
    'landscape';
  o.detail =
    styles.find((s) => ['detailed', 'concise', 'standard'].includes(s)) ||
    'standard';
  if (
    !o.style ||
    !['portrait', 'square', 'landscape'].includes(o.orientation) ||
    styles.some(
      (s) => ![o.style, o.format, o.orientation, o.detail].includes(s),
    )
  )
    throw Error('invalid style');
  o.notebook = e.notebook_id;
  o.focus =
    e.focus_prompt +
    ' ' +
    (charlie
      ? 'Clearly label media as generated, never archival. Invent no quotes or dates. Omit disputed production rates and 1942 output splits.'
      : 'Give a practical operator takeaway. Exclude internal repository and project names, confidence percentages and preview URLs. Only rewritelabs.io may appear as a domain.');
  o.video = o.type === 'audio';
  o.minutes = 5;
  o.stylePrompt = o.showJson = o.archetype = null;
}
export function publish(o, base, api) {
  const dbFile = path.join(base, 'creation.sqlite');
  let pending,
    db,
    lock,
    job,
    dir,
    stage = 'lock',
    outcome = 'failed',
    error;
  const dry = o.dryRun;
  const record = {
    queue_id: null,
    brand: Object.hasOwn(folders, o.brand) ? o.brand : null,
    type: o.type,
    notebook: !o.brand && safe(o.notebook) ? o.notebook : null,
    artifact_id: null,
  };
  const get = (k) =>
    db?.prepare('SELECT value FROM state WHERE key=?').get(k)?.value;
  const set = (k, v) =>
    db.prepare('INSERT OR REPLACE INTO state VALUES (?,?)').run(k, v);
  const save = () => set('pending', JSON.stringify(job));
  try {
    if (!dry) {
      fs.mkdirSync(base, { recursive: true });
      // A separate SQLite write lock survives concurrent launches and releases on process death.
      lock = new DatabaseSync(path.join(base, 'creation.lock'));
      try {
        lock.exec('BEGIN IMMEDIATE');
      } catch (err) {
        if (err.errcode !== 5) throw err;
        outcome = 'busy';
        return;
      }
      db = new DatabaseSync(dbFile);
      db.exec(
        'CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY,value TEXT)',
      );
    } else if (fs.existsSync(dbFile))
      db = new DatabaseSync(dbFile, { readOnly: true });
    stage = 'queue';
    if (
      o.brand &&
      (!Object.hasOwn(folders, o.brand) || o.share || o.sharePublic || o.resume)
    )
      throw Error('invalid social options');
    pending = get('pending');
    if (pending) {
      job = JSON.parse(pending);
      if (
        !job.id &&
        o.resume &&
        safe(o.resume) &&
        o.notebook === job.opts.notebook &&
        !dry
      ) {
        job.id = o.resume;
        save();
      }
      // A scheduled recovery must never inherit an earlier request to enable public sharing.
      if (job.opts.sharePublic) {
        job.opts.sharePublic = false;
        job.opts.share = false;
      }
      o = job.opts;
      console.error('Resuming prior job', job.id || 'unknown');
    } else {
      let entry;
      if (o.brand) {
        dir = path.join(root, folders[o.brand]);
        const names = fs.readdirSync(dir);
        if (o.alternate) {
          if (o.brand !== cic) throw Error('invalid slot');
          if (
            names.some(
              (n) =>
                n.endsWith('.manifest.json') &&
                read(path.join(dir, n)).status !== 'awaiting-file',
            )
          ) {
            outcome = 'awaiting-approval';
            return;
          }
          o.type = get('next') || 'video';
        }
        const type = o.type === 'audio' ? 'audio-visualizer' : o.type;
        record.type = type;
        const queue = read(path.join(root, 'topic-queue.json'));
        entry = (queue.entries instanceof Array ? queue.entries : queue).find(
          (e) =>
            e.status === 'pending' &&
            e.brand === o.brand &&
            e.asset_type === type &&
            (!safe(e.id) ||
              (!get('done:' + e.id) && !names.includes(e.id + '.done.json'))),
        );
        if (!entry) {
          outcome = 'empty';
          return;
        }
        if (
          !safe(entry.id) ||
          /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(entry.id)
        )
          throw Error('invalid id');
        record.queue_id = entry.id;
        record.notebook = safe(entry.notebook_id) ? entry.notebook_id : null;
        configure(o, entry);
      }
      job = { entry, opts: o, id: o.resume, created: new Date().toISOString() };
    }
    const e = job.entry;
    if (e) dir = path.join(root, folders[e.brand]);
    Object.assign(record, {
      brand: e?.brand || null,
      type: e?.asset_type || o.type,
      queue_id: e?.id || null,
      notebook: safe(o.notebook) ? o.notebook : null,
      artifact_id: safe(job.id) ? job.id : null,
    });
    const args = api.buildCreateArgs(o);
    if (dry) {
      outcome = 'dry-run';
      if (e) console.log(JSON.stringify(e));
      if (job.id)
        console.log(
          'nlm studio status',
          o.notebook,
          '--artifact-id',
          job.id,
          '--full --json',
        );
      else if (!pending)
        console.log(
          'nlm ' +
            args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' '),
        );
      else console.log('Creation outcome unknown, reconcile before retry');
      return;
    }
    stage = 'create';

    if (!pending) {
      if (!job.id) {
        // Reserve before the RPC. A lost create response requires explicit reconciliation by ID.
        save();
        const result = api.runNlm(args);
        job.id = api.extractArtifactId(result);
        if (!job.id && /RESOURCE_EXHAUSTED/i.test(JSON.stringify(result)))
          throw Error('RESOURCE_EXHAUSTED');
      }
      if (!safe(job.id)) throw Error('unknown artifact');
      record.artifact_id = job.id;
      save();
    }
    if (!safe(job.id)) throw Error('unknown artifact');
    if (pending && !dry && get('active'))
      fs.appendFileSync(
        path.join(base, 'social-creation.log'),
        JSON.stringify({
          ...JSON.parse(get('active')),
          outcome: 'interrupted',
        }) + '\n',
      );
    set(
      'active',
      JSON.stringify({ ...record, timestamp: new Date().toISOString() }),
    );
    console.error('Polling', job.id);
    stage = 'poll';
    const until = Date.now() + o.timeoutSeconds * 1000;
    while (true) {
      const result = api.runNlm(
        api.addProfile(
          [
            'studio',
            'status',
            o.notebook,
            '--artifact-id',
            job.id,
            '--full',
            '--json',
          ],
          o.profile,
        ),
      );
      const item = api.extractArtifactRecord(result, job.id);
      if (
        /RESOURCE_EXHAUSTED/i.test(String(item?.error ?? result?.error ?? ''))
      )
        throw Error('RESOURCE_EXHAUSTED');
      if (api.extractArtifactId(item) !== job.id) throw Error('wrong artifact');
      const status = String(item.status).toLowerCase();
      if (['completed', 'ready'].includes(status)) break;
      if (['failed', 'error', 'cancelled'].includes(status)) {
        set('pending', '');
        throw Error('terminal ' + JSON.stringify(item));
      }
      if (Date.now() >= until) throw Error('timeout');
      api.sleepSync(o.pollSeconds * 1000);
    }
    stage = 'download';
    fs.mkdirSync(o.outDir, { recursive: true });
    const name = [
      job.created.slice(0, 10),
      o.type,
      o.notebook.slice(0, 8).replace(/[^\w-]/g, '_'),
      job.id,
    ].join('_');
    if (!job.files) {
      const temp = fs.mkdtempSync(path.join(o.outDir, '.download-'));
      const files = api.downloadOutputs({ ...o, outDir: temp }, job.id, name);
      for (const [key, file] of Object.entries(files)) {
        const target = path.join(o.outDir, path.basename(file));
        if (!fs.statSync(file).size) throw Error('empty download');
        if (!fs.existsSync(target))
          fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL);
        if (digest(file) !== digest(target)) throw Error('collision');
        files[key] = target;
        fs.unlinkSync(file);
      }
      fs.rmdirSync(temp);
      job.files = files;
      save();
    }
    if (e) {
      stage = 'bridge';
      deliver(job, job.files.video || job.files.infographic, dir);
      set('done:' + e.id, job.id);
      if (o.alternate)
        set('next', o.type === 'video' ? 'infographic' : 'video');
    }
    set('pending', '');
    if (o.share) stage = 'share';
    const share = o.share
      ? api.runNlm(
          api.addProfile(
            [
              'share',
              o.sharePublic ? 'public' : 'status',
              o.notebook,
              '--artifact-id',
              job.id,
              '--json',
            ],
            o.profile,
          ),
        )
      : null;
    console.log(
      JSON.stringify({
        type: o.type,
        notebook_id: o.notebook,
        artifact_id: job.id,
        files: job.files,
        share,
      }),
    );
    outcome = 'ready';
  } catch (err) {
    error =
      {
        ENOENT: 'missing-file',
        EEXIST: 'collision',
        EACCES: 'access-denied',
        ENOSPC: 'disk-full',
      }[err.code] ||
      {
        timeout: 'timeout',
        'unknown artifact': 'creation-uncertain',
        'copy mismatch': 'copy-mismatch',
        'invalid style': 'invalid-style',
        collision: 'collision',
      }[err.message] ||
      stage + '-failed';
    if (/RESOURCE_EXHAUSTED/i.test(err.message)) {
      error = 'quota-unknown';
      try {
        const windows = api.runNlm(
          api.addProfile(['usage', '--json'], o.profile),
        ).windows;
        if (
          windows?.length &&
          windows.every((w) => typeof w.percent_remaining === 'number')
        )
          error = windows.some((w) => w.percent_remaining <= 0)
            ? 'plan-limit'
            : 'probable-backend-rate-limit';
      } catch {}
      if (stage === 'create' && !pending && !job?.id) set('pending', '');
    } else if (
      stage === 'create' &&
      !pending &&
      !job?.id &&
      ['ENOENT', 'EACCES', 'EINVAL'].includes(err.code)
    ) {
      set('pending', '');
    }
    if (!dry && record.queue_id && dir && fs.existsSync(dir)) {
      const marker = path.join(dir, record.queue_id + '.failed.json');
      if (!fs.existsSync(marker)) writeNew(marker, { ...record, stage, error });
    }
    throw Error(stage + ' ' + error);
  } finally {
    if (!dry && db) set('active', '');
    db?.close();
    lock?.close();
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      ...record,
      stage,
      outcome,
      error,
    });
    if (!dry)
      fs.appendFileSync(path.join(base, 'social-creation.log'), line + '\n');
    console.error(line);
  }
}
