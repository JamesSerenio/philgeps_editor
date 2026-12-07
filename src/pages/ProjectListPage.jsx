import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createBlankBiddingProject, getBiddingProjects } from '../services/projectService'
import ProjectCard from '../components/ProjectCard'
import { isBiddingProjectClosed } from '../lib/projectFormatters'
import DashboardIcon from '../components/DashboardIcon'

export default function ProjectListPage() {
  const [search, setSearch] = useState('')
  const [showDone, setShowDone] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const requestVersion = useRef(0)

  async function loadProjects() {
    const version = ++requestVersion.current
    setLoading(true)
    setError('')

    try {
      const { data, error } = await getBiddingProjects()

      if (error) throw error

      if (version === requestVersion.current) setProjects(data ?? [])
    } catch (err) {
      console.error(err)
      if (version === requestVersion.current) setError(`Unable to load projects: ${err.message || 'Failed to load projects'}`)
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }

  async function openBlankEditor() {
    setCreating(true)
    setError('')

    try {
      const { data, error: createError } = await createBlankBiddingProject()
      if (createError) throw createError
      navigate(`/project/${data.id}`)
    } catch (err) {
      console.error(err)
      setError(`Unable to create a blank editor: ${err.message || 'Failed to create a blank bidding document project'}`)
    } finally {
      setCreating(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    async function initialLoad() {
      setNow(Date.now())
      const version = ++requestVersion.current
      setLoading(true)
      setError('')

      try {
        const { data, error } = await getBiddingProjects()

        if (error) throw error

        if (!cancelled && version === requestVersion.current) {
          setProjects(data ?? [])
        }
      } catch (err) {
        console.error(err)

        if (!cancelled && version === requestVersion.current) {
          setError(`Unable to load projects: ${err.message || 'Failed to load projects'}`)
        }
      } finally {
        if (!cancelled && version === requestVersion.current) {
          setLoading(false)
        }
      }
    }

    initialLoad()
    window.addEventListener('focus', initialLoad)
    window.addEventListener('project-metadata-saved', initialLoad)

    return () => {
      cancelled = true
      window.removeEventListener('focus', initialLoad)
      window.removeEventListener('project-metadata-saved', initialLoad)
    }
  }, [])
  const query = search.trim().toLowerCase()
  const matchingProjects = projects.filter((project) => [
    project.is_manual && 'blank project',
    project.title, project.project_title, project.projectTitle,
    project.reference_number, project.reference_no, project.referenceNumber,
    project.procuring_entity, project.entity, project.lgu,
    project.classification, project.area_of_delivery,
  ].some((value) => String(value || '').toLowerCase().includes(query)))
  const doneProjects = matchingProjects.filter(project => isBiddingProjectClosed(project, now))
  const activeProjects = matchingProjects.filter(project => !isBiddingProjectClosed(project, now))
  const visibleProjects = showDone ? doneProjects : activeProjects
  const searchLabel = showDone ? 'Search Done projects' : 'Search projects for preparation'

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div><span className="eyebrow">PhilGEPS • BID DOCS EDITOR</span><h1>Bidding Documents</h1><p>Projects selected for bidding document preparation</p></div>
          <div className="header-actions">
            <button className="button-primary new-editor-button" onClick={openBlankEditor} disabled={creating}><DashboardIcon name="document" />{creating ? 'Opening…' : 'New Blank Editor'}</button>
            <button className="button-secondary refresh-button" onClick={loadProjects} disabled={loading || creating}><DashboardIcon name="refresh" />{loading ? 'Refreshing…' : 'Refresh'}</button>
          </div>
        </div>
      </header>
      <main className="project-content" aria-busy={loading}>
        <div className="results-summary project-list-filters" role="group" aria-label="Project status">
          <button type="button" className="button-secondary" aria-pressed={!showDone} onClick={() => setShowDone(false)}>For Preparation ({activeProjects.length})</button>
          <button type="button" className="button-secondary" aria-pressed={showDone} onClick={() => setShowDone(true)}>Done ({doneProjects.length})</button>
        </div>
        <div className="section-heading"><div><h2>{showDone ? 'Done projects' : 'Projects for preparation'}</h2></div><span>All times in Philippine time</span></div>
        <section className="search-panel" role="search" aria-labelledby="project-search-label">
          <label id="project-search-label" htmlFor="project-search">{searchLabel}</label>
          <div className="search-field">
            <DashboardIcon name="search" />
            <input id="project-search" type="search" placeholder="Project title, LGU, reference no., or procuring entity…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
        </section>
        {loading && <div className="message" role="status">Loading projects…</div>}
        {error && <div className="error" role="alert">{error}</div>}
        {!loading && !error && visibleProjects.length === 0 && <div className="message" role="status">{query ? `No projects match “${search}” in this list.` : showDone ? 'No closed projects yet.' : 'No open projects for bidding document preparation.'}</div>}
        <div className="project-grid">
          {visibleProjects.map((project) => (
            <ProjectCard key={project.id} project={project} now={now} done={showDone} onOpenEditor={(projectId) => navigate(`/project/${projectId}`)} />
          ))}
        </div>
      </main>
    </div>
  )
}
