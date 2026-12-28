export function Leaderboard({ top }) { 
    return ( 
        <ol className="board-list">  
        {top.map((p, i) => ( 
        <li key={p.nickname} className="board-row">
          <span className="rank num">{i + 1}</span>
          <span>{p.nickname}</span>
          <span className="num">{p.score.toLocaleString()}</span>
        </li>
        ))}
        </ol>
    );
}