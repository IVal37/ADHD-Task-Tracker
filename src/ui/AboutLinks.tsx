import { copy } from '../copy.ts'

const words = copy.aboutLinks
const page = (path: string) => `${import.meta.env.BASE_URL}${path}/`

/** Quiet links at the end of Settings. */
export function AboutLinks() {
  return (
    <section className="stack account" aria-labelledby="about-heading">
      <h2 id="about-heading" className="subhead">{words.heading}</h2>
      <p className="between">
        <a className="link" href={page('about')}>{words.about}</a>
        <a className="link" href={page('privacy')}>{words.privacy}</a>
        <a className="link" href={`mailto:${copy.feedbackEmail}`}>{words.feedback}</a>
      </p>
    </section>
  )
}
