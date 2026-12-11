import {useState, useRef, type FormEvent, type DragEvent} from 'react';
import {Mail, Clock, ArrowLeft, Upload, Loader2, X} from 'lucide-react';
import {api, type SenderSettings, type ScheduleInput, parseEmails, localDate} from '../api';
import {Icon, Button, PageHead, ErrorBox} from '../components/UI';

export function Compose({settings, onBack, onScheduled}: {
  settings: SenderSettings;
  onBack: () => void;
  onScheduled: (count: number) => void;
}) {
  const [senderId, setSender] = useState(settings.senders[0]?.id ?? '');
  const [raw, setRaw] = useState('');
  const [uploaded, setUploaded] = useState<string[]>([]);
  const [filenames, setFilenames] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [start, setStart] = useState(localDate(Date.now() + 120000));
  const [draftStart, setDraftStart] = useState('');
  const [dateError, setDateError] = useState('');
  const [delay, setDelay] = useState(settings.minDelaySeconds);
  const [limit, setLimit] = useState(Math.min(20, settings.maxHourlyLimit));
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const dateDialog = useRef<HTMLDialogElement>(null);
  const readingRef = useRef(false);
  const submitting = useRef(false);
  const operation = useRef<{payload: string; key: string} | null>(null);
  const recipients = [...new Set([...uploaded, ...parseEmails(raw)])];
  const visibleRecipients = showAll ? recipients : recipients.slice(0, 8);

  async function handleFile(file: File | undefined) {
    if (!file || readingRef.current || submitting.current) return;
    setError('');
    if (!/\.(csv|txt)$/i.test(file.name)) {
      setError('Choose a CSV or TXT recipient list.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Choose a CSV or TXT file under 5 MB.');
      return;
    }
    readingRef.current = true;
    setReading(true);
    try {
      const addresses = parseEmails(await file.text());
      if (!addresses.length) {
        setError('No valid email addresses found in the file.');
        return;
      }
      setUploaded(prev => [...new Set([...prev, ...addresses])]);
      setFilenames(prev => [...new Set([...prev, file.name])]);
    } catch {
      setError('Unable to read this file.');
    } finally {
      readingRef.current = false;
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  function removeRecipient(address: string) {
    setUploaded(prev => prev.filter(email => email !== address));
    // Remove all matching occurrences, keeping other typed text intact.
    setRaw(prev => prev.replace(
      /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      match => match.toLowerCase() === address ? '' : match
    ));
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (!saving && !readingRef.current) void handleFile(e.dataTransfer.files[0]);
  }

  function openSendLater() {
    setDraftStart(start);
    setDateError('');
    dateDialog.current?.showModal();
  }

  function selectTomorrow(hour: number) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(hour, 0, 0, 0);
    setDraftStart(localDate(tomorrow.getTime()));
    setDateError('');
  }

  function confirmSendLater() {
    const time = Date.parse(draftStart);
    if (!Number.isFinite(time) || time <= Date.now()) {
      setDateError('Choose a future date and time.');
      return;
    }
    setStart(draftStart);
    setDateError('');
    dateDialog.current?.close();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current || readingRef.current) return;
    setError('');
    if (!recipients.length) {
      setError('Please provide at least one valid recipient.');
      return;
    }
    if (recipients.length > settings.maxRecipients) {
      setError('Recipient limit is ' + settings.maxRecipients);
      return;
    }
    const time = Date.parse(start);
    if (!Number.isFinite(time) || time < Date.now() - 60000) {
      setError('Choose a future start time.');
      return;
    }
    const input: ScheduleInput = {
      senderId,
      recipients,
      subject: subject.trim(),
      body: body.trim(),
      startAt: new Date(time).toISOString(),
      delaySeconds: delay,
      hourlyLimit: limit
    };
    const payload = JSON.stringify(input);
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = {payload, key: crypto.randomUUID()};
    }
    submitting.current = true;
    setSaving(true);
    try {
      const result = await api<{count: number}>('/emails/schedule', {
        method: 'POST',
        headers: {'Idempotency-Key': operation.current.key},
        body: payload
      });
      onScheduled(result.count);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return <>
    <button className="back" onClick={onBack} disabled={saving}>
      <Icon icon={ArrowLeft}/>Back to scheduled
    </button>
    <PageHead title="Compose New Email" subtitle="Create a message and schedule it for a recipient list.">
      <span className="tag">Ethereal SMTP</span>
    </PageHead>

    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <label className="field-label" htmlFor="from">From</label>
        <select id="from" value={senderId} onChange={e => setSender(e.target.value)}>
          {settings.senders.map(s => <option key={s.id} value={s.id}>{s.name} · {s.email}</option>)}
        </select>
      </div>

      <div className="form-row recipient-row">
        <label className="field-label" htmlFor="to">To</label>
        <div className="recipients">
          <input id="to" value={raw} onChange={e => setRaw(e.target.value)}
            placeholder="recipient@example.com, another@example.com"/>
          <div className={'chips' + (showAll ? ' expanded-chips' : '')}>
            {visibleRecipients.map(r => <span className="chip" key={r}>
              <span>{r}</span>
              <button type="button" className="remove-recipient" title={'Remove ' + r}
                aria-label={'Remove ' + r} onClick={() => removeRecipient(r)} disabled={saving || reading}>
                <Icon icon={X}/>
              </button>
            </span>)}
            {recipients.length > 8 && <button type="button" className="chip chip-toggle"
              aria-expanded={showAll} onClick={() => setShowAll(v => !v)}>
              {showAll ? 'Show less' : '+' + (recipients.length - 8) + ' more'}
            </button>}
          </div>
          {recipients.length > 0 && <div className="recipient-count" role="status">
            {recipients.length} unique recipient{recipients.length === 1 ? '' : 's'} detected
          </div>}
          {filenames.length > 0 && <div className="fileinfo">
            {filenames.join(', ')} · {uploaded.length} imported addresses{' '}
            <button type="button" className="text-link" disabled={saving || reading}
              onClick={() => {
                setUploaded([]);
                setFilenames([]);
                if (fileRef.current) fileRef.current.value = '';
              }}>Remove uploads</button>
          </div>}
        </div>
        <input className="hidden" ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain"
          onChange={e => {const file = e.target.files?.[0]; e.currentTarget.value = ''; void handleFile(file);}}/>
        <div className={'upload-zone' + (dragging ? ' is-dragging' : '')}
          onDragOver={e => {e.preventDefault(); if (!saving && !reading) setDragging(true);}}
          onDragLeave={e => {if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDragging(false);}}
          onDrop={handleDrop}>
          <Button icon={reading ? Loader2 : Upload} variant="outline"
            disabled={saving || reading} onClick={() => fileRef.current?.click()}>
            {reading ? 'Reading…' : 'Upload list'}
          </Button>
          <span className="hint">or drop a CSV / TXT</span>
        </div>
      </div>

      <div className="form-row">
        <label className="field-label" htmlFor="subject">Subject</label>
        <input id="subject" maxLength={250} required placeholder="Subject"
          value={subject} onChange={e => setSubject(e.target.value)}/>
      </div>

      <div className="configgrid">
        <div className="field">
          <label htmlFor="start">Start date & time</label>
          <input id="start" type="datetime-local" required value={start}
            onChange={e => setStart(e.target.value)}/>
          <Button variant="outline send-later-trigger" icon={Clock} onClick={openSendLater}
            disabled={saving}>Send Later options</Button>
          <span className="hint">Local time: {Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
        </div>
        <div className="field">
          <label htmlFor="delay">Delay between emails (seconds)</label>
          <input id="delay" type="number" min={settings.minDelaySeconds} max={3600}
            required value={delay} onChange={e => setDelay(Number(e.target.value))}/>
        </div>
        <div className="field">
          <label htmlFor="hourly">Hourly limit per sender</label>
          <input id="hourly" type="number" min={1} max={settings.maxHourlyLimit}
            required value={limit} onChange={e => setLimit(Number(e.target.value))}/>
        </div>
      </div>

      <div className="editor">
        <div className="editor-toolbar">
          <Icon icon={Mail}/><b>Message body</b><span className="grow"/>
          <span className="muted">Plain text</span>
        </div>
        <textarea aria-label="Message body" required maxLength={50000} value={body}
          placeholder="Type your message…" onChange={e => setBody(e.target.value)}/>
      </div>
      <div className="note">
        {recipients.length} unique recipient{recipients.length === 1 ? '' : 's'} · minimum {delay}s spacing · {limit} emails per hour. Excess jobs are automatically rescheduled to the next available hour. Ethereal captures emails safely.
      </div>
      <ErrorBox message={error}/>
      <div className="form-footer">
        <Button onClick={onBack} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" icon={saving ? Loader2 : Clock}
          disabled={saving || reading}>{saving ? 'Scheduling…' : 'Schedule emails'}</Button>
      </div>
    </form>

    {/* Outside the scheduling form so dialog controls never submit emails. */}
    <dialog ref={dateDialog} className="send-later-dialog" aria-labelledby="send-later-title">
      <div className="dialog-heading">
        <h2 id="send-later-title">Send Later</h2>
        <button className="iconbtn" type="button" aria-label="Close Send Later"
          onClick={() => dateDialog.current?.close()}><Icon icon={X}/></button>
      </div>
      <div className="field">
        <label htmlFor="draft-start">Pick date & time</label>
        <input id="draft-start" type="datetime-local" value={draftStart}
          onChange={e => {setDraftStart(e.target.value); setDateError('');}}/>
        <span className="hint">Local time: {Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
      </div>
      <div className="send-presets">
        {[10, 11, 15].map(hour => <Button key={hour} onClick={() => selectTomorrow(hour)}>
          Tomorrow, {hour > 12 ? hour - 12 : hour}:00 {hour >= 12 ? 'PM' : 'AM'}
        </Button>)}
      </div>
      <ErrorBox message={dateError}/>
      <div className="dialog-actions">
        <Button onClick={() => dateDialog.current?.close()}>Cancel</Button>
        <Button variant="primary" onClick={confirmSendLater}>Done</Button>
      </div>
    </dialog>
  </>;
}
