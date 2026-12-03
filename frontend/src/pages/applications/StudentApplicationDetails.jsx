import {Link} from 'react-router-dom';
import ApplicationShifts from './ApplicationShifts.jsx';
import ApplicationReviewLink from './ApplicationReviewLink.jsx';
import {ApplicationCv,applicationStatuses,jobStatuses,applicationDate} from './ApplicationContent.jsx';

export default function StudentApplicationDetails({application:a,now}) {
  const decidedStatus=a.status==='JOB_CANCELLED'?a.status_before_cancel:a.status;
  const decisionLabel=decidedStatus==='APPROVED'?'Được duyệt lúc':decidedStatus==='REJECTED'?'Bị từ chối lúc':'Quyết định lúc';
  const canReview=a.status==='APPROVED' && a.job.status==='COMPLETED';
  return <>
    <section className="application-detail-section application-overview" aria-label="Kết quả ứng tuyển">
      <h2 className="application-detail-job-title">{a.job.title}</h2>
      <dl className="application-info-rows">
        <div><dt>Trạng thái đơn</dt><dd><span className={`application-result result-${a.status.toLowerCase()}`} aria-label={`Trạng thái đơn: ${applicationStatuses[a.status]}`}>{applicationStatuses[a.status]}</span></dd></div>
        <div><dt>Trạng thái công việc</dt><dd><span className={`application-result result-${a.job.status.toLowerCase()}`} aria-label={`Trạng thái tin: ${jobStatuses[a.job.status]}`}>{jobStatuses[a.job.status]}</span></dd></div>
      </dl>
    </section>
    <section className="application-detail-section" aria-labelledby="application-info-title">
      <h3 id="application-info-title">Thông tin ứng tuyển</h3>
      <dl className="application-info-rows">
        <div><dt>Ứng viên</dt><dd>{a.student.full_name}</dd></div>
        <div><dt>Nộp lúc</dt><dd><time dateTime={a.applied_at}>{applicationDate(a.applied_at)}</time></dd></div>
        {a.decided_at && <div><dt>{decisionLabel}</dt><dd><time dateTime={a.decided_at}>{applicationDate(a.decided_at)}</time></dd></div>}
      </dl>
      {a.status==='JOB_CANCELLED' && a.status_before_cancel && <p>Trước khi hủy: {applicationStatuses[a.status_before_cancel]}</p>}
      {a.job.status==='CANCELLED' && <div className="application-warning">
        {a.job.cancelled_at && <p>Hủy lúc {applicationDate(a.job.cancelled_at)}</p>}
        {a.job.cancel_reason && <p>Lý do hủy: {a.job.cancel_reason}</p>}
        <p>Công việc đã hủy; các ca đăng ký được giữ để xem lịch sử và không còn hiệu lực.</p>
      </div>}
    </section>
    <section className="application-detail-section" aria-labelledby="application-shifts-title">
      <h3 id="application-shifts-title">Ca làm việc đã đăng ký</h3>
      <ApplicationShifts application={a} now={now}/>
    </section>
    <section className="application-detail-section" aria-labelledby="application-cv-title">
      <h3 id="application-cv-title">CV đã nộp</h3>
      <div className="application-submitted-cv"><ApplicationCv application={a} showCvSize={false} emptyLabel="Bạn không nộp CV"/></div>
    </section>
    <section className="application-detail-section application-review-section" aria-labelledby="application-review-title">
      <h3 id="application-review-title">Đánh giá trải nghiệm làm việc</h3>
      <p className="application-detail-hint">{canReview?'Xem và chia sẻ trải nghiệm với nhà tuyển dụng.':'Bạn có thể đánh giá nhà tuyển dụng khi đơn được duyệt và công việc đã hoàn thành.'}</p>
      <ApplicationReviewLink className="primary-button application-review-button" applicationId={a.application_id} canReview={canReview} reviewLabel="Đánh giá nhà tuyển dụng"/>
      <Link className="secondary-button" to={`/jobs/${a.job_id}`}>Xem chi tiết tin tuyển dụng</Link>
    </section>
  </>;
}
