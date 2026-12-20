export function Placeholder({ title }: { title: string }) {
  return (
    <>
      <h1 className="title">{title}</h1>
      <div className="empty">Nothing here yet. This page arrives with the first claim checks.</div>
    </>
  )
}
