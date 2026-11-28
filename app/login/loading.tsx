export default function LoginLoading() {
  return (
    <main className="au-page" aria-label="Loading sign-in page" aria-busy="true">
      <div className="au-card au-loading" aria-hidden="true">
        <div className="au-skeleton brand" />
        <div className="au-skeleton title" />
        <div className="au-skeleton control" />
        <div className="au-skeleton control" />
      </div>
    </main>
  );
}
