import React, { useEffect, useRef } from 'react'
import * as echarts from 'echarts'

interface EChartProps {
  option: Record<string, any>
  height?: number | string
  className?: string
  onClick?: (params: any) => void
}

export const EChart: React.FC<EChartProps> = ({ option, height = 300, className = '', onClick }) => {
  const ref = useRef<HTMLDivElement | null>(null)
  const instRef = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const chart = echarts.init(el, undefined, { renderer: 'canvas' })
    instRef.current = chart

    const ro = new ResizeObserver(() => {
      chart.resize()
    })
    ro.observe(el)

    return () => {
      ro.disconnect()
      chart.dispose()
      instRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = instRef.current
    if (!chart) return
    chart.setOption(option, { notMerge: true, lazyUpdate: false })
  }, [option])

  useEffect(() => {
    const chart = instRef.current
    if (!chart || !onClick) return
    chart.off('click')
    chart.on('click', onClick)
    return () => {
      chart.off('click')
    }
  }, [onClick])

  return (
    <div
      ref={ref}
      style={{ width: '100%', height: typeof height === 'number' ? `${height}px` : height }}
      className={className}
    />
  )
}
