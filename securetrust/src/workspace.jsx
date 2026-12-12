import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CreditCard, FileCheck2, Headphones, Hospital, LayoutGrid, Printer, QrCode, Search, Settings, ShieldCheck, User, UsersRound, FileText, MessageSquare, Link2 } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { roles, status } from './copy';
import { useCopy } from './lang';
import { AccountSecurity } from './account-security';
import { authError } from './session';
import {
  staffRoles, useRows, Feedback, useActions, ActionsError,
  MemberEkyc, CardDownload, OperatorEkyc, OperatorEkycTab, RoleSwitch,
  ReviewWorklist, CaseReview, CardStatusLookup, CardActions,
  AgencyWorkspace, CardDelivery, FamilyAddition, IdentityLink,
  HospitalSearch, Referrals, ReferralInbox, SecurityAlerts, VerifyCardQr,
  requestStatusLabel, requestKindLabel, ekycStatusLabel, fulfillmentLabel, fmtDate,
} from './bis-workflows';
import { ClaimsStatus } from './claims';
import { ClaimSubmit } from './claim-submit';
import { Grievance } from './grievance';
import { GrievanceTrack } from './grievance-track';
import { AbhaLink } from './abha';
import { AbhaCreate } from './abha-create';
import { Enroll } from './enroll';
import { DocumentVault } from './document-vault';
import { FaceVerification } from './face-verification';

const date = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));

function Records({ role, onOpen, revision, refresh, cardOnly }) {
  const c = useCopy();
  const [criterion, setCriterion] = useState('FAMILY_ID');
  const [input, setInput] = useState('');
  const [region, setRegion] = useState('');
  const [district, setDistrict] = useState('');
  const [filters, setFilters] = useState({ criterion: 'FAMILY_ID', needle: '', state: '', district: '' });
  const [page, setPage] = useState(0);
  const records = useRows(async () => {
    let identityIds = null;
    if (filters.criterion === 'IDENTITY' && filters.needle) {
      const { data: members } = await supabase.from('st_members').select('beneficiary_id').ilike('identity_ref', `${filters.needle}%`);
      identityIds = [...new Set((members || []).map(m => m.beneficiary_id))];
    }
    let q = supabase.from('st_beneficiaries').select('id,reference,full_name,state,district,scheme,sub_scheme,locality_type,locality,st_cases(status),st_cards(id,issued_at,expires_at,revoked_at,status,fulfillment_status)').order('created_at', { ascending: false }).order('id').range(page * 20, page * 20 + 19);
    if (filters.needle) {
      if (filters.criterion === 'FAMILY_ID') q = q.ilike('reference', `${filters.needle}%`);
      else if (filters.criterion === 'NAME') q = q.ilike('full_name', `%${filters.needle}%`);
      else if (filters.criterion === 'STATE_ID') q = q.ilike('state_id', `${filters.needle}%`);
      else if (filters.criterion === 'IDENTITY') q = q.in('id', identityIds?.length ? identityIds : ['00000000-0000-0000-0000-000000000000']);
    }
    if (filters.criterion === 'RURAL') q = q.eq('locality_type', 'Rural');
    if (filters.criterion === 'URBAN') q = q.eq('locality_type', 'Urban');
    if (filters.state) q = q.eq('state', filters.state);
    if (filters.district) q = q.ilike('district', `%${filters.district}%`);
    return q;
  }, [revision, filters, page]);
  const { act, pending, error } = useActions(refresh);
  const criteria = [['FAMILY_ID', c.searchFamilyId], ['IDENTITY', c.searchIdentity], ['NAME', c.searchName], ['STATE_ID', c.searchStateId], ['RURAL', c.searchRural], ['URBAN', c.searchUrban]];
  return (
    <section className="panel">
      <h2>{cardOnly ? c.wsCards : c.searchTitle}</h2>
      <p className="muted">{cardOnly ? c.searchCardNote : c.searchNote}</p>
      {!cardOnly && (
        <form className="filters bis-filters" onSubmit={e => { e.preventDefault(); setPage(0); setFilters({ criterion, needle: input.trim().replace(/[%_\\]/g, ''), state: region, district: district.trim() }); }}>
          <label>{c.searchScheme}<select defaultValue="PMJAY"><option>PMJAY</option></select></label>
          <label>{c.searchState}<select value={region} onChange={e => setRegion(e.target.value)}><option value="">{c.searchAllStates}</option><option>Maharashtra</option></select></label>
          <label>{c.searchSubScheme}<select defaultValue="PMJAY CHIRAYU EXT (NHM)"><option>PMJAY CHIRAYU EXT (NHM)</option><option>PMJAY</option></select></label>
          <label>{c.searchDistrict}<input value={district} onChange={e => setDistrict(e.target.value)} maxLength={48} placeholder="Pune" /></label>
          <label>{c.searchBy}<select value={criterion} onChange={e => { setCriterion(e.target.value); setInput(''); }}>{criteria.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>{c.searchValue}<input value={input} onChange={e => setInput(e.target.value)} maxLength={50} placeholder={criterion === 'FAMILY_ID' ? 'ST-…' : c.searchPlaceholder} disabled={criterion === 'RURAL' || criterion === 'URBAN'} /></label>
          <button className="primary"><Search size={17} /> {c.searchButton}</button>
        </form>
      )}
      <Feedback state={records} />
      <ActionsError error={error} />
      {records.data?.length === 0 && (
        <div className="empty">
          <UsersRound size={27} />
          <h3>{c.searchEmpty}</h3>
          <p>{role === 'beneficiary' && !filters.needle && !filters.state ? c.searchEmptyBeneficiary : c.searchEmptyOther}</p>
          {role === 'beneficiary' && !filters.needle && !filters.state && <button className="primary" disabled={pending} onClick={async () => { const id = await act('sample'); if (id) onOpen(id); }}>{c.searchCreateHousehold}</button>}
        </div>
      )}
      {records.data?.map(b => (
        <div className="record" key={b.id}>
          <div>
            <strong>{b.full_name}</strong>
            <small>{b.district}, {b.state} · {b.reference}</small>
          </div>
          <span className="pill">{b.st_cards?.status === 'deactivated' || b.st_cards?.revoked_at ? c.searchCardDeactivated : b.st_cards?.id ? `${c.searchTestCard} · ${fulfillmentLabel[b.st_cards.fulfillment_status] || c.searchIssued}` : status[b.st_cases?.status] || c.searchNotSubmitted}</span>
          <button className="secondary" aria-label={`${c.searchView} ${b.full_name}`} onClick={() => onOpen(b.id)}>{c.searchView} <ArrowRight size={16} /></button>
        </div>
      ))}
      {(page > 0 || records.data?.length === 20) && (
        <div className="actions">
          <button className="secondary" disabled={!page} onClick={() => setPage(page - 1)}>{c.searchPrevious}</button>
          <button className="secondary" disabled={records.data?.length !== 20} onClick={() => setPage(page + 1)}>{c.searchNext}</button>
        </div>
      )}
    </section>
  );
}

function Detail({ id, role, profile, back, refresh, revision }) {
  const c = useCopy();
  const data = useRows(() => supabase.from('st_beneficiaries').select('id,reference,full_name,state,district,scheme,sub_scheme,locality_type,locality,state_id,owner_id,st_members(id,full_name,relationship,gender,birth_year,identity_ref,ekyc_status,verified_at),st_cases(status,updated_at),st_cards(*)').eq('id', id).single(), [id, revision]);
  const ownerProfile = useRows(() => data.data ? supabase.from('st_profiles').select('mobile').eq('id', data.data.owner_id).maybeSingle() : Promise.resolve({ data: null, error: null }), [data.data?.owner_id]);
  const requests = useRows(() => supabase.from('st_requests').select('*').eq('beneficiary_id', id).order('submitted_at', { ascending: false }).limit(20), [id, revision]);
  const { act, pending, error } = useActions(refresh);
  const [view, setView] = useState(null);
  const [viewMemberId, setViewMemberId] = useState(null);
  const [newName, setNewName] = useState('');
  const [newRel, setNewRel] = useState('');
  const [newGender, setNewGender] = useState('');
  const [newBirthYear, setNewBirthYear] = useState('');
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editRel, setEditRel] = useState('');
  const b = data.data;
  const step = b?.st_cases?.status;
  const card = b?.st_cards;
  const canManage = role === 'beneficiary' || staffRoles.includes(role) || role === 'admin';
  const isOperator = staffRoles.includes(role);
  const operatorVerified = Boolean(profile?.ekyc_verified_at);
  async function addMember() {
    if (!newName || !newRel) return;
    const result = await act('member_add', id, JSON.stringify({ full_name: newName, relationship: newRel, gender: newGender || null, birth_year: newBirthYear ? Number(newBirthYear) : null }));
    if (result) { setNewName(''); setNewRel(''); setNewGender(''); setNewBirthYear(''); }
  }
  async function saveMember(member) {
    if (!editName || !editRel) return;
    const result = await act('member_edit', id, JSON.stringify({ id: member.id, full_name: editName, relationship: editRel }));
    if (result) { setEditId(null); setEditName(''); setEditRel(''); }
  }
  async function removeMember(member) {
    if (!confirm(c.detailRemoveConfirm)) return;
    await act('member_remove', id, JSON.stringify({ id: member.id }));
  }
  if (view === 'ekyc' && b) {
    const member = b.st_members.find(m => m.id === viewMemberId);
    if (member) return <MemberEkyc beneficiary={b} member={member} role={role} card={card} ownerMobile={ownerProfile.data?.mobile || null} back={() => setView(null)} refresh={refresh} />;
  }
  if (view === 'delivery' && b && card) {
    return <CardDelivery beneficiary={b} card={card} role={role} back={() => setView(null)} refresh={refresh} />;
  }
  if (view === 'addition' && b) {
    return <FamilyAddition beneficiary={b} role={role} back={() => setView(null)} refresh={refresh} />;
  }
  if (view === 'link' && b) {
    const member = b.st_members.find(m => m.id === viewMemberId);
    if (member) return <IdentityLink beneficiary={b} member={member} back={() => setView(null)} refresh={refresh} />;
  }
  return (
    <>
      <button className="text-button" onClick={back}><ArrowLeft size={16} /> {c.detailBack}</button>
      <Feedback state={data} />
      {b && (
        <div className="detail-grid">
          <section className="panel">
            <span className="pill">{c.detailHousehold}</span>
            <h2>{b.full_name}</h2>
            <p>{b.district}, {b.state}</p>
            <p className="reference">{b.reference}</p>
            <p className="muted">{b.scheme} · {b.sub_scheme} · {b.locality_type}{b.locality ? ` · ${b.locality}` : ''}{b.state_id ? ` · ${c.detailStateId.replace('{id}', b.state_id)}` : ''}</p>
            <h3>{c.detailFamily}</h3>
            {b.st_members.map(member => (
              <div className="record" key={member.id}>
                <div>
                  {editId === member.id ? (
                    <>
                      <input value={editName} onChange={e => setEditName(e.target.value)} maxLength={100} />
                      <input value={editRel} onChange={e => setEditRel(e.target.value)} maxLength={50} />
                      <button className="secondary" onClick={() => saveMember(member)}>{c.detailSave}</button>
                      <button className="secondary" onClick={() => setEditId(null)}>{c.detailCancel}</button>
                    </>
                  ) : (
                    <>
                      <strong>{member.full_name}</strong>
                      <span className="muted">{member.relationship}</span>
                      <small>{ekycStatusLabel[member.ekyc_status] || member.ekyc_status}{member.identity_ref ? ` · ${member.identity_ref}` : ''}</small>
                      {canManage && (
                        <>
                          <button className="secondary" onClick={() => { setEditId(member.id); setEditName(member.full_name); setEditRel(member.relationship); }}>{c.detailEdit}</button>
                          <button className="secondary" onClick={() => removeMember(member)}>{c.detailRemove}</button>
                        </>
                      )}
                      <span className="actions">
                        <button className="secondary" onClick={() => { setViewMemberId(member.id); setView('ekyc'); }}>{member.ekyc_status === 'identified' ? c.detailStartEkyc : c.detailViewEkyc}</button>
                        {isOperator && card && <button className="secondary" onClick={() => { setViewMemberId(member.id); setView('link'); }}>{member.identity_ref ? c.detailViewIdentity : c.detailLinkIdentity}</button>}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ))}
            {isOperator && card && <button className="secondary" onClick={() => setView('addition')}>{c.detailAddMember}</button>}
          </section>
          {canManage && (
            <section className="panel">
              <h3>{c.detailAddMember}</h3>
              <form className="stack" onSubmit={e => { e.preventDefault(); void addMember(); }}>
                <label>{c.fieldName}<input value={newName} onChange={e => setNewName(e.target.value)} maxLength={100} required /></label>
                <label>{c.detailRelationship}<input value={newRel} onChange={e => setNewRel(e.target.value)} maxLength={50} required /></label>
                <label>{c.detailGender}<select value={newGender} onChange={e => setNewGender(e.target.value)}><option value="">{c.detailNotSpecified}</option><option>{c.detailFemale}</option><option>{c.detailMale}</option><option>{c.detailOther}</option></select></label>
                <label>{c.detailBirthYear}<input value={newBirthYear} onChange={e => setNewBirthYear(e.target.value.replace(/\D/g, ''))} maxLength={4} inputMode="numeric" placeholder="1990" /></label>
                <button className="primary" disabled={pending}>{c.detailAdd}</button>
              </form>
            </section>
          )}
          <section className="panel">
            <h2>{c.detailVerificationCard}</h2>
            <p className="muted">{c.detailTestNote}</p>
            <p className="pill">{status[step] || c.searchNotSubmitted}</p>
            {step && <p>{c.detailUpdated.replace('{date}', date(b.st_cases.updated_at))}</p>}
            <ActionsError error={error} />
            <div className="actions">
              {(role === 'beneficiary' || isOperator) && (!step || step === 'rejected') && <button disabled={pending} className="primary" onClick={() => act('submit', id)}>{c.detailSubmitTest}</button>}
              {role === 'beneficiary' && step === 'approved' && !card && <button className="primary" disabled={pending} onClick={() => act('issue', id)}>{c.detailIssueCard}</button>}
              {role === 'admin' && card && !card.revoked_at && <button className="secondary" disabled={pending} onClick={() => { if (confirm(c.detailRevokeConfirm)) act('revoke', id); }}>{c.detailRevoke}</button>}
              {isOperator && card && <button className="secondary" disabled={pending} onClick={() => setView('delivery')}>{c.detailDelivery}</button>}
            </div>
            {card && <CardDownload beneficiary={{ ...b, owner_mobile: ownerProfile.data?.mobile || null }} card={card} role={role} refresh={refresh} />}
          </section>
          <section className="panel">
            <h2>{c.detailRequests}</h2>
            <p className="muted">{c.detailRequestsNote}</p>
            <Feedback state={requests} />
            {requests.data?.length === 0 && <p className="muted">{c.detailRequestsEmpty}</p>}
            {requests.data?.map(r => {
              const memberName = r.member_id ? b.st_members.find(m => m.id === r.member_id)?.full_name : null;
              const stage = r.status === 'rejected' ? 3 : r.status === 'approved' || r.status === 'auto_approved' ? 3 : r.status === 'pending_sha' || r.status === 'isa_recommended_rejection' ? 2 : 1;
              return (
                <div className="record request-progress" key={r.id}>
                  <div>
                    <strong>{requestKindLabel[r.kind]}{memberName ? ` · ${memberName}` : ''}</strong>
                    <small>{r.id} · {fmtDate(r.submitted_at)}</small>
                    <div className="progress-steps" aria-label={c.detailProgress.replace('{status}', requestStatusLabel[r.status] || r.status)}>
                      <span className={stage >= 1 ? 'on' : ''}>{c.detailSubmitted}</span>
                      <span className={stage >= 2 ? 'on' : ''}>{c.detailIsaReview}</span>
                      <span className={stage >= 3 ? 'on' : ''}>{r.status === 'rejected' ? c.detailRejected : c.detailShaDecision}</span>
                    </div>
                  </div>
                  <span className="pill">{requestStatusLabel[r.status] || r.status}{r.score !== null ? ` · ${r.score}%` : ''}</span>
                </div>
              );
            })}
          </section>
          <Referrals beneficiary={b} role={role} profile={profile} refresh={refresh} />
        </div>
      )}
    </>
  );
}

function Support({ revision, refresh }) {
  const c = useCopy();
  const tickets = useRows(() => supabase.from('st_support').select('id,message,created_at').order('created_at', { ascending: false }).limit(20), [revision]);
  const [message, setMessage] = useState('');
  const { act, pending, error } = useActions(refresh);
  return (
    <div className="detail-grid">
      <section className="panel">
        <h2>{c.supportTitle}</h2>
        <p className="muted">{c.supportNote}</p>
        <form className="stack" onSubmit={async e => { e.preventDefault(); if (await act('support', null, message)) setMessage(''); }}>
          <label>{c.supportLabel}<textarea required minLength={10} maxLength={600} value={message} onChange={e => setMessage(e.target.value)} /></label>
          <button className="primary" disabled={pending}>{c.supportSubmit}</button>
          <ActionsError error={error} />
        </form>
      </section>
      <section className="panel">
        <h2>{c.supportRecent}</h2>
        <Feedback state={tickets} />
        {tickets.data?.length === 0 && <p>{c.supportEmpty}</p>}
        {tickets.data?.map(t => <div className="ticket" key={t.id}><strong>{date(t.created_at)}</strong><p>{t.message}</p></div>)}
      </section>
    </div>
  );
}

function Admin({ revision, refresh }) {
  const c = useCopy();
  const profiles = useRows(() => supabase.from('st_profiles').select('id,role,created_at,mobile,assigned_roles,active_role').order('created_at', { ascending: false }).limit(100), [revision]);
  const assignments = useRows(() => supabase.from('st_assignments').select('actor_id,beneficiary_id').order('actor_id').limit(100), [revision]);
  const { act, pending, error } = useActions(refresh);
  return (
    <div className="detail-grid">
      <section className="panel">
        <h2>{c.adminRoleTitle}</h2>
        <Feedback state={profiles} />
        <form className="stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); act('role', f.get('account'), f.get('role')); }}>
          <label>{c.adminSelectAccount}<select name="account" required><option value="">{c.adminSelectAccount}</option>{profiles.data?.filter(p => p.role !== 'admin').map(p => <option value={p.id} key={p.id}>{p.id} · {roles[p.role][0]}</option>)}</select></label>
          <label>{c.adminNewRole}<select name="role">{Object.entries(roles).filter(([key]) => key !== 'admin').map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <p className="muted">{c.adminRoleNote}</p>
          <button className="primary" disabled={pending}>{c.adminSaveRole}</button>
        </form>
        <ActionsError error={error} />
      </section>
      <section className="panel">
        <h2>{c.adminAssignments}</h2>
        <p className="muted">{c.adminAssignmentsNote}</p>
        <form className="stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); act('assign', f.get('record').trim(), f.get('account')); }}>
          <label>{c.adminRecordId}<input name="record" required maxLength={36} /></label>
          <label>{c.adminStaffAccount}<select name="account" required><option value="">{c.adminSelectStaff}</option>{profiles.data?.filter(p => [...staffRoles, 'isa', 'sha'].includes(p.role)).map(p => <option value={p.id} key={p.id}>{p.id} · {roles[p.role][0]}</option>)}</select></label>
          <button className="primary" disabled={pending}>{c.adminAssign}</button>
        </form>
        <Feedback state={assignments} />
        {assignments.data?.map(a => <div className="ticket" key={`${a.actor_id}-${a.beneficiary_id}`}><p>{c.adminRecord.replace('{id}', a.beneficiary_id)}<br />{c.adminStaff.replace('{id}', a.actor_id)}</p><button className="secondary" disabled={pending} onClick={() => act('unassign', a.beneficiary_id, a.actor_id)}>{c.adminRemoveAssignment}</button></div>)}
      </section>
    </div>
  );
}

function Audit() {
  const c = useCopy();
  const [page, setPage] = useState(0);
  const [check, setCheck] = useState('');
  const [busy, setBusy] = useState(false);
  const entries = useRows(() => supabase.from('st_ledger').select('position,prior,hash,event').order('position', { ascending: false }).range(page * 30, page * 30 + 29), [page]);
  function download() { const url = URL.createObjectURL(new Blob([JSON.stringify(entries.data, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = `securetrust-audit-page-${page + 1}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  return (
    <section className="panel">
      <h2>{c.auditTitle}</h2>
      <p className="muted">{c.auditNote}</p>
      <div className="actions">
        <button className="primary" disabled={busy} onClick={async () => { setBusy(true); const { data, error } = await supabase.rpc('st_check_ledger'); setCheck(error ? c.auditCheckError : data.valid ? c.auditCheckOk.replace('{n}', data.events) : c.auditCheckFail); setBusy(false); }}>{c.auditCheck}</button>
        <button className="secondary" disabled={!entries.data?.length} onClick={download}>{c.auditExport}</button>
      </div>
      <p role="status">{check}</p>
      <Feedback state={entries} />
      {entries.data?.length === 0 && <p>{c.auditEmpty}</p>}
      {entries.data?.map(e => <details className="ticket" key={e.position}><summary>#{e.position} · {e.event.action} · {date(e.event.at)}</summary><pre>{JSON.stringify(e, null, 2)}</pre></details>)}
      {(page > 0 || entries.data?.length === 30) && <div className="actions"><button className="secondary" disabled={!page} onClick={() => setPage(page - 1)}>{c.searchPrevious}</button><button className="secondary" disabled={entries.data?.length !== 30} onClick={() => setPage(page + 1)}>{c.searchNext}</button></div>}
    </section>
  );
}

function Profile({ session }) {
  const c = useCopy();
  const profile = useRows(() => supabase.from('st_profiles').select('id,role,created_at,mobile,assigned_roles,active_role,ekyc_verified_at').eq('id', session.user.id).single(), [session.user.id]);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const isBeneficiary = profile.data?.role === 'beneficiary';
  async function changePassword(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPassword(''); setNewPassword(''); setMessage(c.profileUpdated);
    } catch (error) { setMessage(authError(error)); }
    finally { setBusy(false); }
  }
  return (
    <section className="panel">
      <span className="pill">{c.profilePill}</span>
      <h2>{c.profileTitle}</h2>
      {isBeneficiary ? <p>{c.profileMobile.replace('{value}', profile.data?.mobile ? `+91 ${profile.data.mobile.slice(2)}` : c.profileMobileUnlinked)}</p> : <p>{c.profileEmail.replace('{value}', session.user.email)}</p>}
      <p>{c.profileRole.replace('{role}', profile.data?.role || '—').replace('{label}', roles[profile.data?.role]?.[0] || c.profileMember)}</p>
      {profile.data?.assigned_roles?.length > 1 && <p>{c.profileAssignedRoles.replace('{roles}', profile.data.assigned_roles.join(', '))}</p>}
      <p>{c.profileSince.replace('{date}', profile.data?.created_at ? new Date(profile.data.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—')}</p>
      {!isBeneficiary && (
        <>
          <h3>{c.profileChangePassword}</h3>
          <form className="stack" onSubmit={changePassword}>
            <label>{c.profileCurrent}<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
            <label>{c.profileNew}<input type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={10} /></label>
            <button className="primary" disabled={busy}>{busy ? c.profileUpdating : c.profileUpdate}</button>
            {message && <p role="status">{message}</p>}
          </form>
        </>
      )}
    </section>
  );
}

function OnboardingBanner({ session, onSecurity }) {
  const c = useCopy();
  const [state, setState] = useState({ loading: true, hasPasskey: false, mobile: null });
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(`st-onboard-dismissed-${session.user.id}`) === '1'; } catch { return false; } });
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ data: profile }, { data: keys }] = await Promise.all([
          supabase.from('st_profiles').select('mobile').eq('id', session.user.id).maybeSingle(),
          supabase.from('st_passkeys').select('id').eq('owner_id', session.user.id).is('revoked_at', null).limit(1),
        ]);
        if (active) setState({ loading: false, hasPasskey: Boolean(keys?.length), mobile: profile?.mobile || null });
      } catch { if (active) setState({ loading: false, hasPasskey: false, mobile: null }); }
    })();
    return () => { active = false; };
  }, [session.user.id]);
  if (state.loading || dismissed || (state.hasPasskey && state.mobile)) return null;
  function dismiss() { setDismissed(true); try { localStorage.setItem(`st-onboard-dismissed-${session.user.id}`, '1'); } catch {} }
  return (
    <section className="panel onboarding-banner" aria-label={c.onboardLabel}>
      <div>
        <h2>{c.onboardTitle}</h2>
        <p className="muted">{c.onboardNote.replace('{extra}', state.mobile ? '' : c.onboardExtra)}</p>
        <div className="actions">
          <button className="primary" onClick={onSecurity}><ShieldCheck size={16} /> {c.onboardSetup}</button>
          <button className="secondary" onClick={dismiss}>{c.onboardLater}</button>
        </div>
      </div>
    </section>
  );
}

export function Workspace({ session }) {
  const c = useCopy();
  const [tab, setTab] = useState('overview');
  const [selected, setSelected] = useState(null);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(v => v + 1);
  const profile = useRows(() => supabase.from('st_profiles').select('id,role,active_role,assigned_roles,ekyc_verified_at,hospital_id,mobile').eq('id', session.user.id).single(), [session.user.id, revision]);
  const permission = useRows(() => supabase.rpc('st_role'), [session.access_token, revision]);
  const role = permission.data;
  if (!permission.loading && !role) return <main className="wrap inner-page"><p role="alert">Sign out and complete sign-in again. Staff access requires mobile verification.</p></main>;
  const [title, description] = roles[role] || [c.wsTitle, ''];
  const isOperator = staffRoles.includes(role);
  const operatorVerified = Boolean(profile.data?.ekyc_verified_at);
  const tabs = [
    ['overview', c.wsOverview, LayoutGrid],
    ...(role && role !== 'auditor' ? [['records', c.wsRecords, UsersRound]] : []),
    ...(role === 'beneficiary' ? [['cards', c.wsCards, CreditCard], ['hospitals', c.wsHospitals, Hospital], ['claims', c.claimsTitle, FileText], ['claim-submit', c.claimSubmitTitle, FileText], ['grievance', c.grievanceTitle, MessageSquare], ['grievance-track', c.trackTitle, Search], ['abha', c.abhaTitle, Link2], ['abha-create', c.abhaCreateTitle, Link2], ['enroll', c.enrollTitle, UsersRound], ['document-vault', c.documentVaultTitle, FileText], ['face-verification', c.faceVerificationTitle, ShieldCheck]] : []),
    ...(['hospital', 'csc'].includes(role) ? [['op-ekyc', c.wsOpEkyc, FileCheck2]] : []),
    ...(isOperator ? [['verify-qr', c.wsVerifyQr, QrCode], ['monitoring', c.wsMonitoring, ShieldCheck]] : []),
    ...(['isa', 'sha'].includes(role) ? [['review', c.wsReview, FileCheck2], ['card-status', c.wsCardStatus, Search], ...(role === 'sha' ? [['card-actions', c.wsCardActions, ShieldCheck], ['monitoring', c.wsMonitoring, ShieldCheck]] : [])] : []),
    ...(role === 'agency' ? [['agency', c.wsAgency, Printer]] : []),
    ...(role === 'hospital' && profile.data?.hospital_id ? [['referrals', c.wsReferrals, Hospital]] : []),
    ...(role === 'admin' ? [['admin', c.wsAdmin, Settings]] : []),
    ...(['admin', 'auditor'].includes(role) ? [['audit', c.wsAudit, ShieldCheck]] : []),
    ['profile', c.wsProfile, User],
    ['support', c.wsSupport, Headphones],
    ['security', c.wsSecurity, FileCheck2],
  ];
  function go(key) { setSelected(null); setSelectedRequest(null); setTab(key); }
  return (
    <main id="main" className="wrap inner-page">
      <div className="workspace-heading">
        <p className="section-label"><span />{c.wsLabel}</p>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
        {role && <RoleSwitch profile={profile.data} refresh={refresh} />}
      </div>
      {!role ? <Feedback state={profile} /> : (
        <div className="workspace">
          <nav className="workspace-nav" aria-label={c.wsTitle}>
            {tabs.map(([key, label, Icon]) => <button type="button" key={key} className={tab === key ? 'on' : ''} aria-current={tab === key ? 'page' : undefined} onClick={() => go(key)}><Icon size={17} />{label}</button>)}
          </nav>
          <div className="workspace-content">
            {role === 'beneficiary' && <OnboardingBanner session={session} onSecurity={() => go('security')} />}
            {tab === 'overview' ? (
              <section className="panel">
                <span className="pill">{c.wsTestEnv}</span>
                <h2>{c.wsWelcome}</h2>
                <p>{c.wsSignedInAs} {role === 'beneficiary' ? c.wsBeneficiaryOtp : session.user.email}</p>
                {['hospital', 'csc'].includes(role) && !operatorVerified && <p className="field-note">{c.wsCompleteOpEkyc}</p>}
                <div className="actions">
                  {tabs.slice(1, 4).map(([key, label]) => <button className="secondary" key={key} onClick={() => go(key)}>{label}<ArrowRight size={16} /></button>)}
                </div>
              </section>
            ) : ['records', 'cards'].includes(tab) && role !== 'auditor' ? (
              selected ? (
                <>
                  <Detail id={selected} role={role} profile={profile.data} back={() => setSelected(null)} {...{ refresh, revision }} />
                  {role === 'admin' && <p className="muted reference">{c.wsRecordId.replace('{id}', selected)}</p>}
                </>
              ) : <Records role={role} cardOnly={tab === 'cards'} onOpen={setSelected} {...{ refresh, revision }} />
            ) : tab === 'op-ekyc' && ['hospital', 'csc'].includes(role) ? (
              <OperatorEkycTab profile={profile.data} refresh={refresh} />
            ) : tab === 'review' && ['isa', 'sha'].includes(role) ? (
              selectedRequest ? <CaseReview requestId={selectedRequest} role={role} back={() => setSelectedRequest(null)} refresh={refresh} /> : <ReviewWorklist role={role} onOpen={setSelectedRequest} refresh={refresh} />
            ) : tab === 'card-status' && ['isa', 'sha'].includes(role) ? (
              selectedRequest ? <CaseReview requestId={selectedRequest} role={role} back={() => setSelectedRequest(null)} refresh={refresh} /> : <CardStatusLookup role={role} onOpen={setSelectedRequest} />
            ) : tab === 'card-actions' && role === 'sha' ? (
              <CardActions refresh={refresh} />
            ) : tab === 'verify-qr' && isOperator ? (
              <VerifyCardQr />
            ) : tab === 'monitoring' && (role === 'sha' || isOperator) ? (
              <SecurityAlerts />
            ) : tab === 'agency' && role === 'agency' ? (
              selected ? <Detail id={selected} role={role} profile={profile.data} back={() => setSelected(null)} {...{ refresh, revision }} /> : <AgencyWorkspace refresh={refresh} onDeliver={setSelected} />
            ) : tab === 'referrals' && role === 'hospital' ? (
              <ReferralInbox profile={profile.data} refresh={refresh} />
            ) : tab === 'hospitals' && role === 'beneficiary' ? (
              <HospitalSearch />
            ) : tab === 'claims' && role === 'beneficiary' ? (
              <ClaimsStatus embedded />
            ) : tab === 'claim-submit' && role === 'beneficiary' ? (
              <ClaimSubmit embedded />
            ) : tab === 'grievance' && role === 'beneficiary' ? (
              <Grievance embedded />
            ) : tab === 'grievance-track' && role === 'beneficiary' ? (
              <GrievanceTrack embedded />
            ) : tab === 'abha' && role === 'beneficiary' ? (
              <AbhaLink embedded />
            ) : tab === 'abha-create' && role === 'beneficiary' ? (
              <AbhaCreate embedded />
            ) : tab === 'enroll' && role === 'beneficiary' ? (
              <Enroll embedded />
            ) : tab === 'document-vault' && role === 'beneficiary' ? (
              <DocumentVault session={session} />
            ) : tab === 'face-verification' && role === 'beneficiary' ? (
              <FaceVerification session={session} />
            ) : tab === 'admin' && role === 'admin' ? (
              <Admin {...{ refresh, revision }} />
            ) : tab === 'audit' && ['admin', 'auditor'].includes(role) ? (
              <Audit />
            ) : tab === 'profile' ? (
              <Profile {...{ session }} />
            ) : tab === 'support' ? (
              <Support {...{ refresh, revision }} />
            ) : tab === 'security' ? (
              <AccountSecurity email={session.user.email} role={role} />
            ) : (
              <p>{c.wsSelectSection}</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
