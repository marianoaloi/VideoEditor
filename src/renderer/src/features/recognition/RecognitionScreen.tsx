/** Recognition workspace (spec §4.1-§4.4): a 1/4-panel image strip with accept/ignore/restore. */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import { call } from '../../app/api'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { useNotify } from '../../app/notifications/notify'
import { descriptionLine, visiblePanels } from './logic'
import { activePanelSet, selectRecognition } from './recognitionSlice'
import {
  acceptCurrent,
  ignoreCurrent,
  openRecognitionFolder,
  restorePrevious
} from './recognitionThunks'
import { useRecognitionKeys } from './useRecognitionKeys'

export default function RecognitionScreen() {
  const dispatch = useAppDispatch()
  const toast = useNotify()
  const state = useAppSelector(selectRecognition)
  const panels = visiblePanels(state.items, state.position)
  const description = descriptionLine(state.items, state.position)

  const openFolder = async (): Promise<void> => {
    try {
      const picked = await call('app:openDirectoryDialog', { title: 'Open a folder of images' })
      if (picked.canceled || picked.path === null) return
      void dispatch(openRecognitionFolder({ dir: picked.path, recursive: false }))
    } catch (error: unknown) {
      toast.apiError(error, 'Opening the folder')
    }
  }

  useRecognitionKeys({
    next: () => void dispatch(acceptCurrent()),
    prev: () => void dispatch(restorePrevious()),
    ignore: () => void dispatch(ignoreCurrent())
  })

  const empty = state.status === 'ready' && state.items.length === 0

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', p: 1, gap: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant="h6" component="h1">
          Recognition
        </Typography>
        <Button size="small" variant="outlined" onClick={() => void openFolder()}>
          Open Folder
        </Button>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flex: 1, minHeight: 0 }}>
        {state.status === 'opening' && <Typography sx={{ p: 2 }}>Scanning...</Typography>}
        {empty && <Typography sx={{ p: 2 }}>No images in this folder.</Typography>}
        {panels.map((item, index) => (
          <Box
            key={item.id}
            data-testid="recognition-panel"
            onClick={() => dispatch(activePanelSet(index))}
            sx={{
              flex: 1,
              minWidth: 0,
              bgcolor: 'common.black',
              border: 2,
              borderColor: index === state.activePanel ? 'primary.main' : 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <img
              src={toMediaUrl(item.path)}
              alt={item.path}
              style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
            />
          </Box>
        ))}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Button size="small" onClick={() => void dispatch(ignoreCurrent())}>
          Ignore (↑)
        </Button>
        <Button size="small" onClick={() => void dispatch(restorePrevious())}>
          Prev (←)
        </Button>
        <Button size="small" variant="contained" onClick={() => void dispatch(acceptCurrent())}>
          Next (→)
        </Button>
        <Typography data-testid="item-label" variant="body2" sx={{ fontFamily: 'monospace' }}>
          {description}
        </Typography>
      </Box>
    </Box>
  )
}
