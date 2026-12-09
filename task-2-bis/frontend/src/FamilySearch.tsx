import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { api } from './api';

const filters = [
  ['scheme', 'Scheme', 'PMJAY'],
  ['state', 'State', 'Haryana'],
  ['subScheme', 'Sub-scheme', 'PMJAY CHIRAYU EXT (NHM)'],
  ['district', 'District', 'Gurugram'],
];
const criteria = [
  ['FAMILY_ID', 'Family ID'], ['IDENTITY', 'Synthetic identity'], ['NAME', 'Name'],
  ['STATE_ID', 'State ID'], ['RURAL', 'Rural locality'], ['URBAN', 'Urban locality'],
];

type Family = {
  id: number;
  reference: string;
  locality: string;
  members: { id: number; name: string; relationship: string; verificationStatus: string;
    linkedIdentityReference: string | null; activeCard: boolean; cardReference: string | null; cardStatus: string | null }[];
};

export function FamilySearch({ operator = false }: { operator?: boolean }) {
  const [criterion, setCriterion] = useState('FAMILY_ID');
  const [query, setQuery] = useState('');
  const [families, setFamilies] = useState<Family[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFamilies(null);
    setError('');
    setLoading(true);
    const params = new URLSearchParams(filters.map(([key, , value]) => [key, value]));
    params.set('criterion', criterion);
    params.set('query', query.trim());
    try {
      const endpoint = operator ? '/operator/families' : '/beneficiary/families';
      setFamilies(await api<Family[]>(endpoint + '?' + params.toString()));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="workspace-card family-workspace">
      <Link className="help-link back" to={operator ? '/operator' : '/'}><ArrowLeft size={17} /> Back to workspace</Link>
      <h1>{operator ? 'Search assigned family records' : 'Find your family record'}</h1>
      <p className="muted">{operator ? 'Find demonstration families assigned to your operator account.'
        : 'Search the demonstration records linked to your beneficiary account.'}</p>
      <form className="family-form" onSubmit={search}>
        <div className="family-filters">
          {filters.map(([key, label, value]) => <label key={key}>{label}
            <select name={key} defaultValue={value}><option>{value}</option></select>
          </label>)}
          <label>Search by<select value={criterion} onChange={event => { setCriterion(event.target.value); setQuery(''); }}>
            {criteria.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>Search value<input value={query} onChange={event => setQuery(event.target.value)}
            placeholder={criterion === 'FAMILY_ID' ? 'DEMO-FAM-001' : 'Enter a sample value'} required maxLength={80} /></label>
        </div>
        <button className="outline" disabled={!query.trim() || loading}><Search size={17} /> {loading ? 'Searching…' : 'Search'}</button>
        {criterion === 'FAMILY_ID' && <button type="button" className="text-button sample-query" onClick={() => setQuery('DEMO-FAM-001')}>
          Use sample family ID
        </button>}
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="family-results" aria-live="polite">
        {families?.length === 0 && <p className="muted">No matching family records.</p>}
        {families?.map(family => (
          <section key={family.reference}>
            <h2>{family.reference} <span>{family.locality}</span></h2>
            {operator && family.members.some(member => member.activeCard) && (
              <Link className="outline family-actions" to={'/operator/family-changes/FAMILY_ADDITION/' + family.id}>Add family member</Link>
            )}
            <div className="table-wrap">
              <table>
                <thead><tr><th scope="col">Member</th><th scope="col">Relationship</th><th scope="col">Verification</th><th scope="col">Action</th></tr></thead>
                <tbody>{family.members.map(member => <tr key={member.id}>
                  <td>{member.name}</td><td>{member.relationship}</td><td>{member.verificationStatus}
                    {member.cardStatus === 'DEACTIVATED' && <span className="field-note card-state-note">Card deactivated</span>}
                  </td>
                  <td><div className="family-member-actions">
                    <Link className="help-link" to={'/ekyc/members/' + member.id} aria-label={'Open e-KYC for ' + member.name}>
                      {member.verificationStatus === 'Identified' ? 'Start e-KYC' : 'View e-KYC'}
                    </Link>
                    {operator && member.activeCard && <Link className="help-link"
                      to={'/operator/family-changes/IDENTITY_LINK/' + member.id} aria-label={'Open identity link for ' + member.name}>
                      {member.linkedIdentityReference ? 'View identity link' : 'Link demo identity'}
                    </Link>}
                    {operator && member.cardReference && <Link className="help-link"
                      to={'/operator/delivery/' + member.cardReference} aria-label={'Open demo delivery for ' + member.name}>
                      Card delivery
                    </Link>}
                  </div></td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
