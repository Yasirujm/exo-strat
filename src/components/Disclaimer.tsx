/**
 * Required by Riot's "Legal Jibber Jabber" fan-content policy for projects using game assets.
 * Rendered as a centred footer at the bottom of each page (pages use a flex column so it sticks
 * to the bottom even when there's little content).
 */
export function Disclaimer() {
  return (
    <footer className="w-full px-4 pt-8 pb-6">
      <p className="mx-auto max-w-3xl text-center text-xs leading-relaxed text-muted-foreground" data-testid="disclaimer">
        Exo Strat was created under Riot Games&apos; &quot;Legal Jibber Jabber&quot; policy using assets owned by Riot
        Games. Riot Games does not endorse or sponsor this project. Game data and images from{" "}
        <a className="underline hover:text-foreground" href="https://valorant-api.com" target="_blank" rel="noreferrer">
          valorant-api.com
        </a>
        .
      </p>
    </footer>
  );
}
