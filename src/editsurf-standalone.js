import { mount } from 'svelte'
import './app.css'
import EditSurfStandalone from './EditSurfStandalone.svelte'

const app = mount(EditSurfStandalone, {
  target: document.getElementById('app'),
})

export default app
