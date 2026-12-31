import React, { useState } from 'react'
import { Page, Tabs } from '../ui'
import Charts from './Charts'
import Warehouse from './Warehouse'

export default function Analysis() {
  const [t, setT] = useState('charts')
  return <Page title="Analysis">
    <Tabs tabs={[['charts', 'Charts'], ['wh', 'Data Warehouse']]} value={t} onChange={setT} />
    <div key={t} className="subpage">{t === 'charts' ? <Charts /> : <Warehouse />}</div>
  </Page>
}
