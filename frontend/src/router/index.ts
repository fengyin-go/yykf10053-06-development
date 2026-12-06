import { createRouter, createWebHistory } from 'vue-router'

import CommView from '@/views/CommView.vue'
import DebriefView from '@/views/DebriefView.vue'
import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/comm', name: 'comm', component: CommView },
    { path: '/debrief', name: 'debrief', component: DebriefView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
