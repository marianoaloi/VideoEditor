/** Queue table, per-job progress and the log view of the selected job. */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import { call } from '@renderer/app/api'
import { useAppDispatch, useAppSelector } from '@renderer/app/hooks'
import { useNotify } from '@renderer/app/notifications/notify'
import { basename } from '@shared/core/paths'
import type { JobStatus } from '@shared/domain/job'
import {
  ActionsCell,
  ClickableRow,
  LogBody,
  LogErrorAlert,
  LogHeaderStack,
  LogPaper,
  LogTitle,
  ProgressHeaderCell,
  QueueTableContainer
} from './JobQueue.styled'
import { isActive } from './jobsLogic'
import { cancelJob, enqueueFiles, jobSelected, type JobItem } from './jobsSlice'

const STATUS_COLOR: Record<JobStatus, 'default' | 'primary' | 'success' | 'error' | 'warning'> = {
  queued: 'default',
  running: 'primary',
  done: 'success',
  error: 'error',
  cancelled: 'warning'
}

function LogView({ job }: { job: JobItem }) {
  const toast = useNotify()
  const [full, setFull] = useState<{ jobId: string; lines: string[] } | null>(null)
  useEffect(() => setFull(null), [job.id])
  const lines = full?.jobId === job.id ? full.lines : job.logTail
  const loadFull = (): void => {
    call('jobs:log', { jobId: job.id })
      .then((result) => setFull({ jobId: job.id, lines: result.lines }))
      .catch((error: unknown) => toast.apiError(error, 'Reading the log'))
  }
  return (
    <LogPaper variant="outlined">
      <LogHeaderStack direction="row" spacing={1}>
        <LogTitle variant="subtitle2" noWrap>
          Log: {basename(job.videoPath)}
        </LogTitle>
        <Button onClick={loadFull}>Load full log</Button>
      </LogHeaderStack>
      {job.error === null ? null : <LogErrorAlert severity="error">{job.error.message}</LogErrorAlert>}
      <LogBody component="pre" aria-label="Job log">
        {lines.length === 0 ? '(no output yet)' : lines.join('\n')}
      </LogBody>
    </LogPaper>
  )
}

export default function JobQueue() {
  const dispatch = useAppDispatch()
  const byId = useAppSelector((state) => state.jobs.byId)
  const order = useAppSelector((state) => state.jobs.order)
  const selectedId = useAppSelector((state) => state.jobs.selectedId)
  const options = useAppSelector((state) => state.jobs.options)
  const jobs = order.map((id) => byId[id]).filter((job): job is JobItem => job !== undefined)
  const selected = selectedId === null ? undefined : byId[selectedId]

  const reprocess = (job: JobItem): void =>
    void dispatch(
      enqueueFiles({ paths: [job.videoPath], options: { ...job.options, ...options }, force: job.jsonPath === null })
    )

  return (
    <Box>
      <QueueTableContainer component={Paper} variant="outlined">
        <Table stickyHeader aria-label="Job queue">
          <TableHead>
            <TableRow>
              <TableCell>Video</TableCell>
              <TableCell>Status</TableCell>
              <ProgressHeaderCell>Progress</ProgressHeaderCell>
              <TableCell>Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {jobs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4}>No jobs yet</TableCell>
              </TableRow>
            ) : null}
            {jobs.map((job) => (
              <ClickableRow
                key={job.id}
                hover
                selected={job.id === selectedId}
                onClick={() => dispatch(jobSelected(job.id))}
              >
                <TableCell title={job.videoPath}>
                  {basename(job.videoPath)} {job.mode === 2 ? '(concat)' : ''}
                </TableCell>
                <TableCell>
                  <Chip label={job.status} color={STATUS_COLOR[job.status]} />
                </TableCell>
                <TableCell>
                  <LinearProgress
                    variant="determinate"
                    value={Math.round(job.progress * 100)}
                    aria-label={`Progress of ${basename(job.videoPath)}`}
                  />
                  <Typography variant="caption">
                    {Math.round(job.progress * 100)}%
                    {job.stepCount > 1 ? ` step ${String(job.stepIndex + 1)}/${String(job.stepCount)}` : ''}
                    {job.speed === null ? '' : ` ${job.speed.toFixed(1)}x`}
                  </Typography>
                </TableCell>
                <ActionsCell>
                  {isActive(job) ? (
                    <Button
                      onClick={(e) => {
                        e.stopPropagation()
                        void dispatch(cancelJob(job.id))
                      }}
                    >
                      Cancel
                    </Button>
                  ) : (
                    <Button
                      onClick={(e) => {
                        e.stopPropagation()
                        reprocess(job)
                      }}
                    >
                      Reprocess
                    </Button>
                  )}
                </ActionsCell>
              </ClickableRow>
            ))}
          </TableBody>
        </Table>
      </QueueTableContainer>
      {selected === undefined ? null : <LogView job={selected} />}
    </Box>
  )
}
