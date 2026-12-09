export type Identity = { name: string; gender: string; birthYear: number };

const fields = [['Name', 'name'], ['Gender', 'gender'], ['Birth year', 'birthYear']] as const;

export function IdentityComparison({ source, verified }: { source: Identity; verified: Identity }) {
  return (
    <div className="table-wrap case-comparison">
      <table>
        <thead><tr><th scope="col">Field</th><th scope="col">Source record</th><th scope="col">Verified sample</th></tr></thead>
        <tbody>{fields.map(([label, key]) => (
          <tr key={key}>
            <th scope="row">{label}</th>
            <td>{source[key]}</td>
            <td className={source[key] !== verified[key] ? 'case-difference' : ''}>{verified[key]}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
