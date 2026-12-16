// Arama sonucundaki tek bir mentoru gösteren kart (sorumlu: Miraç; görünüm: Berat).
// Beklenen veri: { mentor_id, full_name, department, bio, average_rating, review_count,
//                  courses: [{ id, code, name }] }
// "Randevu talep et" bağlantısı UC-4 talep sayfasına gider (Berat); mentör bilgisi rota durumuyla taşınır.
// highlight: aranan ders adı; adında bu metin geçen dersler öne alınır ve vurgulanır.

import { Link } from 'react-router-dom'
import { courseLabel } from '../services/mentorApi.js'
import { avatarTone, initials } from '../utils/initials.js'
import MentorRating from './rating/MentorRating.jsx'

const matches = (course, query) =>
  Boolean(query) && course.name.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr'))

// Eşleşen dersler başa; kendi aralarında gelen sıra korunur.
function orderCourses(courses, query) {
  return [
    ...courses.filter((course) => matches(course, query)),
    ...courses.filter((course) => !matches(course, query)),
  ]
}

export default function MentorCard({ mentor, highlight = '' }) {
  const { full_name: fullName, department, bio, courses = [] } = mentor
  const tone = avatarTone(mentor.mentor_id)

  return (
    <article className="card mentor-card">
      <header className="mentor-card-head">
        <span className={`avatar avatar-large avatar-${tone}`} aria-hidden="true">
          {initials(fullName)}
        </span>
        <div>
          <h3 className="mentor-card-name">{fullName}</h3>
          <p className="mentor-card-department">{department}</p>
          <MentorRating mentor={mentor} />
        </div>
      </header>
      {bio && <p className="mentor-card-bio">{bio}</p>}
      {courses.length > 0 && (
        <>
          <span className="visually-hidden">Verdiği dersler:</span>
          <ul className="course-tags">
            {orderCourses(courses, highlight).map((course) => (
              <li
                key={course.id}
                className="course-tag"
                data-match={matches(course, highlight) || undefined}
              >
                {courseLabel(course)}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mentor-card-actions">
        <Link
          to={`/mentors/${mentor.mentor_id}/randevu-talebi`}
          state={{ mentor }}
          className="btn btn-primary btn-block"
        >
          Randevu talep et<span className="visually-hidden">: {fullName}</span>
        </Link>
      </div>
    </article>
  )
}
