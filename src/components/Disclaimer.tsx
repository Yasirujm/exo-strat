/** Required by Riot's "Legal Jibber Jabber" fan-content policy for projects using game assets. */
export function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs text-muted-foreground ${className}`}>
      Exo Strat was created under Riot Games&apos; &quot;Legal Jibber Jabber&quot; policy using assets owned by Riot
      Games. Riot Games does not endorse or sponsor this project. Game data and images from{" "}
      <a className="underline hover:text-foreground" href="https://valorant-api.com" target="_blank" rel="noreferrer">
        valorant-api.com
      </a>
      .
    </p>
  );
}
