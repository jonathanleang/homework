import { mount } from 'svelte'
import './app.css'
import EditClashStandalone from './EditClashStandalone.svelte'

const app = mount(EditClashStandalone, {
  target: document.getElementById('app'),
})

export default app
