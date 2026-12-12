package com.mercadosolidario.repository;

import com.mercadosolidario.model.RunArrival;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface RunArrivalRepository extends JpaRepository<RunArrival, Long> {

    @Query("SELECT a FROM RunArrival a WHERE a.modality = :modality ORDER BY a.arrivalTime ASC")
    List<RunArrival> findByModalityOrderByArrivalTimeAsc(@Param("modality") String modality);

    @Query("SELECT COUNT(a) FROM RunArrival a WHERE a.modality = :modality")
    long countByModality(@Param("modality") String modality);

    boolean existsByBibNumberAndModality(Integer bibNumber, String modality);
}
